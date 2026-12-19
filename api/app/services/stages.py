"""Stage changes all go through here, so history, follow-ups and offers stay consistent."""

from __future__ import annotations

import datetime as dt

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Application, Offer, Profile, StageEvent, Task
from .common import now_utc, today_for

FOLLOW_UP_TITLE = "Follow up on application"
RESPOND_TITLE = "Respond to offer"


async def record_initial_stage(session: AsyncSession, app: Application, profile: Profile) -> None:
    """Called once when an application is created."""
    session.add(StageEvent(application_id=app.id, from_stage=None, to_stage=app.stage))
    await _apply_side_effects(session, app, profile, previous=None)


async def change_stage(
    session: AsyncSession,
    app: Application,
    profile: Profile,
    to: str,
    close_reason: str | None = None,
    note: str | None = None,
) -> Application:
    if app.stage == to:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Application is already {to}")
    previous = app.stage
    app.stage = to
    app.close_reason = close_reason if to == "closed" else None
    app.stage_changed_at = now_utc()
    session.add(StageEvent(application_id=app.id, from_stage=previous, to_stage=to, note=note))
    await _apply_side_effects(session, app, profile, previous=previous)
    return app


async def _apply_side_effects(
    session: AsyncSession, app: Application, profile: Profile, previous: str | None
) -> None:
    today = today_for(profile)
    if app.stage == "applied":
        if app.applied_on is None:
            app.applied_on = today
        if app.follow_up_on is None or app.follow_up_on < today:
            app.follow_up_on = today + dt.timedelta(days=profile.follow_up_days)
        await _ensure_open_task(session, app, FOLLOW_UP_TITLE, "follow_up", app.follow_up_on)
    elif app.stage == "offer":
        offer = await session.get(Offer, app.id)
        if offer is None:
            offer = Offer(application_id=app.id, currency=app.currency, base_salary=app.pay_max)
            session.add(offer)
            await session.flush()
        await session.refresh(app, attribute_names=["offer"])
        if offer.respond_by:
            await _ensure_open_task(session, app, RESPOND_TITLE, "deadline", offer.respond_by)

    if previous == "applied" and app.stage != "applied":
        # Moving on (or out): the automatic follow-up is no longer needed.
        await _drop_open_task(session, app, FOLLOW_UP_TITLE)


async def _ensure_open_task(
    session: AsyncSession, app: Application, title: str, kind: str, due_on: dt.date | None
) -> None:
    existing = await session.scalar(
        select(Task).where(Task.application_id == app.id, Task.title == title, Task.completed_at.is_(None))
    )
    if existing is None:
        session.add(Task(user_id=app.user_id, application_id=app.id, title=title, kind=kind, due_on=due_on))
    else:
        existing.due_on = due_on


async def _drop_open_task(session: AsyncSession, app: Application, title: str) -> None:
    tasks = await session.scalars(
        select(Task).where(Task.application_id == app.id, Task.title == title, Task.completed_at.is_(None))
    )
    for task in tasks:
        await session.delete(task)


async def sync_offer_deadline(session: AsyncSession, app: Application, offer: Offer) -> None:
    if app.stage == "offer" and offer.respond_by:
        await _ensure_open_task(session, app, RESPOND_TITLE, "deadline", offer.respond_by)
