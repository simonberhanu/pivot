"""Profile, home screen aggregate, contacts and global search."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import current_user
from ..db import get_session
from ..models import Application, Company, Contact
from ..schemas import (
    ContactCreate,
    ContactOut,
    ContactUpdate,
    PipelineOut,
    ProfileOut,
    ProfileUpdate,
    SearchOut,
    WorkMode,
)
from ..services.common import card, get_profile, now_utc, zone
from ..services.pipeline import build_pipeline

router = APIRouter()


@router.get("/me", response_model=ProfileOut, tags=["profile"])
async def me(user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)):
    return await get_profile(session, user_id)


@router.patch("/me", response_model=ProfileOut, tags=["profile"])
async def update_me(
    body: ProfileUpdate, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    profile = await get_profile(session, user_id)
    data = body.model_dump(exclude_unset=True)
    if "timezone" in data and zone(data["timezone"]).key != data["timezone"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown time zone")
    for key, value in data.items():
        setattr(profile, key, value)
    await session.commit()
    await session.refresh(profile)
    return profile


@router.get("/pipeline", response_model=PipelineOut, tags=["pipeline"])
async def pipeline(
    work_mode: WorkMode | None = None,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    return await build_pipeline(session, await get_profile(session, user_id), work_mode)


# ---------- contacts ----------


async def _contact(session: AsyncSession, user_id: str, contact_id: uuid.UUID) -> Contact:
    contact = await session.scalar(
        select(Contact).where(Contact.id == contact_id, Contact.user_id == user_id)
    )
    if contact is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Contact not found")
    return contact


@router.get("/contacts", response_model=list[ContactOut], tags=["contacts"])
async def list_contacts(
    q: str | None = Query(default=None, max_length=100),
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    stmt = select(Contact).where(Contact.user_id == user_id).order_by(Contact.name)
    if q:
        stmt = stmt.where(or_(Contact.name.ilike(f"%{q}%"), Contact.email.ilike(f"%{q}%")))
    return (await session.scalars(stmt)).all()


@router.post("/contacts", response_model=ContactOut, status_code=status.HTTP_201_CREATED, tags=["contacts"])
async def create_contact(
    body: ContactCreate, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    if body.company_id:
        owned = await session.scalar(
            select(Company.id).where(Company.id == body.company_id, Company.user_id == user_id)
        )
        if owned is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
    contact = Contact(user_id=user_id, **body.model_dump())
    session.add(contact)
    await session.commit()
    await session.refresh(contact)
    return contact


@router.patch("/contacts/{contact_id}", response_model=ContactOut, tags=["contacts"])
async def update_contact(
    contact_id: uuid.UUID,
    body: ContactUpdate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    contact = await _contact(session, user_id, contact_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(contact, key, value)
    await session.commit()
    await session.refresh(contact)
    return contact


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["contacts"])
async def delete_contact(
    contact_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    await session.delete(await _contact(session, user_id, contact_id))
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- search ----------


@router.get("/search", response_model=SearchOut, tags=["search"])
async def search(
    q: str = Query(min_length=1, max_length=100),
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    like = f"%{q.strip()}%"
    apps = (
        await session.scalars(
            select(Application)
            .join(Application.company)
            .where(
                Application.user_id == user_id,
                Application.archived_at.is_(None),
                or_(
                    Application.title.ilike(like), Company.name.ilike(like), Application.location.ilike(like)
                ),
            )
            .order_by(Application.stage_changed_at.desc())
            .limit(20)
        )
    ).unique()
    contacts = await session.scalars(
        select(Contact)
        .where(Contact.user_id == user_id, or_(Contact.name.ilike(like), Contact.title.ilike(like)))
        .limit(10)
    )
    now = now_utc()
    return SearchOut(
        applications=[card(a, now) for a in apps],
        contacts=[ContactOut.model_validate(c) for c in contacts],
    )
