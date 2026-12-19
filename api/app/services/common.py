"""Small helpers shared by routers and services: user-scoped lookups, time zones, card building."""

from __future__ import annotations

import datetime as dt
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Application, Company, Profile, Task
from ..schemas import ApplicationCard, AppRef, CompanyRef, InterviewOut, OfferOut, TaskOut


def zone(tz: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(tz or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def now_utc() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def today_for(profile: Profile) -> dt.date:
    return now_utc().astimezone(zone(profile.timezone)).date()


async def get_profile(session: AsyncSession, user_id: str) -> Profile:
    profile = await session.get(Profile, user_id)
    if profile is None:  # created by auth.current_user; only missing if deleted mid-request
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Profile not found")
    return profile


async def get_application(session: AsyncSession, user_id: str, app_id: uuid.UUID) -> Application:
    app = await session.scalar(
        select(Application).where(
            Application.id == app_id, Application.user_id == user_id, Application.archived_at.is_(None)
        )
    )
    if app is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return app


async def company_by_name(session: AsyncSession, user_id: str, name: str) -> Company:
    """Find a company by name (case-insensitive) or create it."""
    clean = " ".join(name.split())
    company = await session.scalar(
        select(Company).where(Company.user_id == user_id, func.lower(Company.name) == clean.lower())
    )
    if company is None:
        company = Company(user_id=user_id, name=clean)
        session.add(company)
        await session.flush()
    return company


def next_interview(app: Application, now: dt.datetime) -> InterviewOut | None:
    upcoming = [
        i for i in app.interviews if i.status == "scheduled" and (i.starts_at is None or i.starts_at >= now)
    ]
    upcoming.sort(key=lambda i: (i.starts_at is None, i.starts_at or now))
    return InterviewOut.model_validate(upcoming[0]) if upcoming else None


def card(app: Application, now: dt.datetime | None = None) -> ApplicationCard:
    now = now or now_utc()
    return ApplicationCard(
        id=app.id,
        title=app.title,
        stage=app.stage,  # type: ignore[arg-type]
        close_reason=app.close_reason,  # type: ignore[arg-type]
        company=CompanyRef(id=app.company.id, name=app.company.name),
        location=app.location,
        work_mode=app.work_mode,  # type: ignore[arg-type]
        pay_min=app.pay_min,
        pay_max=app.pay_max,
        currency=app.currency,
        source=app.source,
        applied_on=app.applied_on,
        follow_up_on=app.follow_up_on,
        stage_changed_at=app.stage_changed_at,
        days_in_stage=max(0, (now - app.stage_changed_at).days),
        next_interview=next_interview(app, now),
        offer=OfferOut.model_validate(app.offer) if app.offer else None,
    )


def app_ref(app: Application | None) -> AppRef | None:
    if app is None:
        return None
    return AppRef(id=app.id, title=app.title, company_name=app.company.name, stage=app.stage)  # type: ignore[arg-type]


def task_out(task: Task) -> TaskOut:
    return TaskOut(
        id=task.id,
        title=task.title,
        kind=task.kind,  # type: ignore[arg-type]
        due_on=task.due_on,
        due_time=task.due_time,
        remind_at=task.remind_at,
        completed_at=task.completed_at,
        interview_id=task.interview_id,
        application=app_ref(task.application),
    )


def visible_task_filter():
    """Tasks of closed or archived applications drop out of the planner."""
    return (Task.application_id.is_(None)) | (
        Task.application.has((Application.archived_at.is_(None)) & (Application.stage != "closed"))
    )
