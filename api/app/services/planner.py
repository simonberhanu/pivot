"""Planner: tasks plus scheduled interviews, grouped by day in the user's time zone."""

from __future__ import annotations

import datetime as dt

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Application, Interview, Profile, Task
from ..schemas import PlannerDay, PlannerItem, PlannerOut
from .common import app_ref, now_utc, today_for, visible_task_filter, zone

KIND_LABEL = {
    "phone": "phone",
    "video": "video",
    "onsite": "onsite",
    "take_home": "take-home",
    "panel": "panel",
}


def _task_item(task: Task) -> PlannerItem:
    assert task.due_on is not None
    return PlannerItem(
        type="task",
        id=task.id,
        title=task.title,
        kind=task.kind,  # type: ignore[arg-type]
        date=task.due_on,
        time=task.due_time,
        done=task.completed_at is not None,
        application=app_ref(task.application),
    )


def _sort(items: list[PlannerItem]) -> list[PlannerItem]:
    return sorted(items, key=lambda i: (i.done, i.time is None, i.time or dt.time.max, i.title))


async def build_planner(
    session: AsyncSession, profile: Profile, start: dt.date | None = None, days: int = 7
) -> PlannerOut:
    tz = zone(profile.timezone)
    today = today_for(profile)
    start = start or today
    end = start + dt.timedelta(days=days - 1)

    tasks = (
        await session.scalars(
            select(Task).where(
                Task.user_id == profile.id,
                Task.due_on.between(start, end),
                visible_task_filter(),
            )
        )
    ).unique()

    window_start = dt.datetime.combine(start, dt.time.min, tz)
    window_end = dt.datetime.combine(end + dt.timedelta(days=1), dt.time.min, tz)
    interviews = (
        await session.execute(
            select(Interview, Application)
            .join(Application, Interview.application_id == Application.id)
            .where(
                Application.user_id == profile.id,
                Application.archived_at.is_(None),
                Application.stage != "closed",
                Interview.status != "cancelled",
                Interview.starts_at >= window_start,
                Interview.starts_at < window_end,
            )
        )
    ).unique()

    by_day: dict[dt.date, list[PlannerItem]] = {}
    for task in tasks:
        item = _task_item(task)
        by_day.setdefault(item.date, []).append(item)
    for interview, app in interviews:
        local = interview.starts_at.astimezone(tz)
        detail = f"Round {interview.round} · {KIND_LABEL.get(interview.kind, interview.kind)}"
        if interview.duration_min:
            detail += f" · {interview.duration_min}m"
        by_day.setdefault(local.date(), []).append(
            PlannerItem(
                type="interview",
                id=interview.id,
                title=interview.title,
                kind="interview",
                date=local.date(),
                time=local.time().replace(second=0, microsecond=0),
                done=interview.status == "completed",
                application=app_ref(app),
                detail=detail,
            )
        )

    overdue_tasks = (
        await session.scalars(
            select(Task).where(
                Task.user_id == profile.id,
                Task.completed_at.is_(None),
                Task.due_on < today,
                visible_task_filter(),
            )
        )
    ).unique()

    completed = await session.scalar(
        select(func.count())
        .select_from(Task)
        .where(
            Task.user_id == profile.id,
            Task.completed_at >= now_utc() - dt.timedelta(days=7),
        )
    )

    return PlannerOut(
        today=today,
        start=start,
        end=end,
        overdue=_sort([_task_item(t) for t in overdue_tasks]),
        days=[PlannerDay(date=d, items=_sort(items)) for d, items in sorted(by_day.items())],
        completed_this_week=completed or 0,
    )
