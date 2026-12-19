"""Notes and interviews addressed by their own id (create lives under /applications/{id})."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import current_user
from ..db import get_session
from ..models import Application, Interview, Note
from ..schemas import InterviewOut, InterviewUpdate, NoteOut, NoteUpdate

router = APIRouter(tags=["notes", "interviews"])


async def _owned(session: AsyncSession, model, item_id: uuid.UUID, user_id: str):
    item = await session.scalar(
        select(model)
        .join(Application, model.application_id == Application.id)
        .where(model.id == item_id, Application.user_id == user_id)
    )
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{model.__name__} not found")
    return item


@router.patch("/notes/{note_id}", response_model=NoteOut)
async def update_note(
    note_id: uuid.UUID,
    body: NoteUpdate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    note = await _owned(session, Note, note_id, user_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(note, key, value)
    await session.commit()
    await session.refresh(note)
    return note


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    note_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    await session.delete(await _owned(session, Note, note_id, user_id))
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/interviews/{interview_id}", response_model=InterviewOut)
async def update_interview(
    interview_id: uuid.UUID,
    body: InterviewUpdate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    interview = await _owned(session, Interview, interview_id, user_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(interview, key, value)
    await session.commit()
    await session.refresh(interview)
    return interview


@router.delete("/interviews/{interview_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_interview(
    interview_id: uuid.UUID,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    await session.delete(await _owned(session, Interview, interview_id, user_id))
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
