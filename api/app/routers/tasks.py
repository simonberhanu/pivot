import datetime as dt
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import current_user
from ..db import get_session
from ..models import Interview, Task
from ..schemas import PlannerOut, TaskCreate, TaskKind, TaskOut, TaskUpdate
from ..services.common import get_application, get_profile, now_utc, task_out, visible_task_filter
from ..services.planner import build_planner

router = APIRouter(tags=["tasks"])


async def _task(session: AsyncSession, user_id: str, task_id: uuid.UUID) -> Task:
    task = await session.scalar(
        select(Task)
        .where(Task.id == task_id, Task.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")
    return task


@router.get("/tasks", response_model=list[TaskOut])
async def list_tasks(
    status_: Literal["open", "done", "all"] = Query(default="open", alias="status"),
    kind: TaskKind | None = None,
    start: dt.date | None = Query(default=None, alias="from"),
    end: dt.date | None = Query(default=None, alias="to"),
    application_id: uuid.UUID | None = None,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    stmt = select(Task).where(Task.user_id == user_id, visible_task_filter())
    if status_ == "open":
        stmt = stmt.where(Task.completed_at.is_(None))
    elif status_ == "done":
        stmt = stmt.where(Task.completed_at.is_not(None))
    if kind:
        stmt = stmt.where(Task.kind == kind)
    if start:
        stmt = stmt.where(Task.due_on >= start)
    if end:
        stmt = stmt.where(Task.due_on <= end)
    if application_id:
        stmt = stmt.where(Task.application_id == application_id)
    stmt = stmt.order_by(Task.due_on.nulls_last(), Task.due_time.nulls_last(), Task.created_at)
    return [task_out(t) for t in (await session.scalars(stmt)).unique()]


@router.post("/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
async def create_task(
    body: TaskCreate, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    if body.application_id:
        await get_application(session, user_id, body.application_id)
    if body.interview_id:
        interview = await session.get(Interview, body.interview_id)
        if interview is None or interview.application_id != body.application_id:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "Interview does not belong to that role"
            )
    task = Task(user_id=user_id, **body.model_dump())
    session.add(task)
    await session.commit()
    return task_out(await _task(session, user_id, task.id))


@router.patch("/tasks/{task_id}", response_model=TaskOut)
async def update_task(
    task_id: uuid.UUID,
    body: TaskUpdate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    task = await _task(session, user_id, task_id)
    data = body.model_dump(exclude_unset=True)
    if "done" in data:
        done = data.pop("done")
        task.completed_at = (task.completed_at or now_utc()) if done else None
    for key, value in data.items():
        setattr(task, key, value)
    await session.commit()
    return task_out(await _task(session, user_id, task.id))


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    await session.delete(await _task(session, user_id, task_id))
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/planner", response_model=PlannerOut)
async def planner(
    start: dt.date | None = None,
    days: int = Query(default=7, ge=1, le=31),
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    return await build_planner(session, await get_profile(session, user_id), start, days)
