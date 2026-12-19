"""The home screen in one query set: stage counts, grouped cards and the upcoming checklist."""

from __future__ import annotations

import datetime as dt

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Application, Profile, Task
from ..schemas import ApplicationCard, PipelineGroups, PipelineOut, StageCounts
from .common import card, now_utc, task_out, today_for, visible_task_filter

GROUP_LIMIT = 20
UPCOMING_LIMIT = 5


def _sort_key(c: ApplicationCard) -> tuple:
    if c.stage == "interview":
        when = c.next_interview.starts_at if c.next_interview and c.next_interview.starts_at else None
        return (when is None, when or dt.datetime.max.replace(tzinfo=dt.UTC))
    if c.stage == "offer":
        respond = c.offer.respond_by if c.offer else None
        return (respond is None, respond or dt.date.max)
    if c.stage == "applied":
        return (c.follow_up_on is None, c.follow_up_on or dt.date.max)
    return (-c.stage_changed_at.timestamp(),)


async def build_pipeline(
    session: AsyncSession, profile: Profile, work_mode: str | None = None
) -> PipelineOut:
    user_id = profile.id
    base = [Application.user_id == user_id, Application.archived_at.is_(None)]
    if work_mode:
        base.append(Application.work_mode == work_mode)

    counts = StageCounts()
    rows = await session.execute(
        select(Application.stage, func.count()).where(*base).group_by(Application.stage)
    )
    for stage, n in rows:
        setattr(counts, stage, n)

    apps = (
        await session.scalars(
            select(Application)
            .where(*base, Application.stage != "closed")
            .order_by(Application.sort_order, Application.stage_changed_at.desc())
        )
    ).unique()
    now = now_utc()
    grouped: dict[str, list[ApplicationCard]] = {"interview": [], "offer": [], "applied": [], "saved": []}
    for app in apps:
        grouped[app.stage].append(card(app, now))
    for stage, cards in grouped.items():
        cards.sort(key=_sort_key)
        grouped[stage] = cards[:GROUP_LIMIT]

    today = today_for(profile)
    tasks = (
        await session.scalars(
            select(Task)
            .where(
                Task.user_id == user_id,
                Task.completed_at.is_(None),
                Task.due_on.is_not(None),
                Task.due_on <= today + dt.timedelta(days=14),
                visible_task_filter(),
            )
            .order_by(Task.due_on, Task.due_time.nulls_last(), Task.created_at)
            .limit(UPCOMING_LIMIT)
        )
    ).unique()

    return PipelineOut(
        today=today,
        counts=counts,
        groups=PipelineGroups(**grouped),
        upcoming=[task_out(t) for t in tasks],
    )
