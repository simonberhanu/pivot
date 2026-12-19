import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import current_user
from ..db import get_session
from ..models import (
    Application,
    ApplicationContact,
    Company,
    Contact,
    Interview,
    Note,
    Offer,
    StageEvent,
    Task,
)
from ..schemas import (
    ApplicationCard,
    ApplicationCreate,
    ApplicationDetail,
    ApplicationUpdate,
    CompanyRef,
    ContactLinkCreate,
    ContactOut,
    InterviewCreate,
    InterviewOut,
    LinkedContact,
    NoteCreate,
    NoteOut,
    OfferOut,
    OfferUpsert,
    Stage,
    StageChange,
    StageEventOut,
)
from ..services.common import card, company_by_name, get_application, get_profile, now_utc, task_out
from ..services.stages import change_stage, record_initial_stage, sync_offer_deadline

router = APIRouter(prefix="/applications", tags=["applications"])


async def build_detail(session: AsyncSession, app: Application) -> ApplicationDetail:
    await session.refresh(app, attribute_names=["interviews", "offer", "company"])
    notes = await session.scalars(
        select(Note).where(Note.application_id == app.id).order_by(Note.pinned.desc(), Note.created_at.desc())
    )
    links = (
        await session.scalars(select(ApplicationContact).where(ApplicationContact.application_id == app.id))
    ).unique()
    contacts = []
    for link in links:
        out = ContactOut.model_validate(link.contact)
        if link.contact.company_id:
            company = await session.get(Company, link.contact.company_id)
            out.company = CompanyRef(id=company.id, name=company.name) if company else None
        contacts.append(LinkedContact(relation=link.relation, contact=out))  # type: ignore[arg-type]
    tasks = (
        await session.scalars(
            select(Task)
            .where(Task.application_id == app.id)
            .order_by(Task.completed_at.is_not(None), Task.due_on.nulls_last(), Task.due_time.nulls_last())
        )
    ).unique()
    history = await session.scalars(
        select(StageEvent).where(StageEvent.application_id == app.id).order_by(StageEvent.occurred_at)
    )
    base = card(app)
    return ApplicationDetail(
        **base.model_dump(),
        employment_type=app.employment_type,  # type: ignore[arg-type]
        job_url=app.job_url,
        description_md=app.description_md,
        created_at=app.created_at,
        interviews=[InterviewOut.model_validate(i) for i in app.interviews],
        notes=[NoteOut.model_validate(n) for n in notes],
        contacts=contacts,
        tasks=[task_out(t) for t in tasks],
        stage_history=[StageEventOut.model_validate(e) for e in history],
    )


@router.get("", response_model=list[ApplicationCard])
async def list_applications(
    stage: Stage | None = None,
    q: str | None = Query(default=None, max_length=100),
    include_closed: bool = False,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    stmt = (
        select(Application)
        .join(Application.company)
        .where(Application.user_id == user_id, Application.archived_at.is_(None))
        .order_by(Application.stage_changed_at.desc())
    )
    if stage:
        stmt = stmt.where(Application.stage == stage)
    elif not include_closed:
        stmt = stmt.where(Application.stage != "closed")
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Application.title.ilike(like), Company.name.ilike(like)))
    apps = (await session.scalars(stmt)).unique()
    now = now_utc()
    return [card(a, now) for a in apps]


@router.post("", response_model=ApplicationDetail, status_code=status.HTTP_201_CREATED)
async def create_application(
    body: ApplicationCreate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    profile = await get_profile(session, user_id)
    company = await company_by_name(session, user_id, body.company_name)
    top = await session.scalar(
        select(func.min(Application.sort_order)).where(
            Application.user_id == user_id, Application.stage == body.stage
        )
    )
    app = Application(
        user_id=user_id,
        company_id=company.id,
        **body.model_dump(exclude={"company_name"}),
        sort_order=(top or 0) - 1,
    )
    session.add(app)
    await session.flush()
    await session.refresh(app, attribute_names=["company", "interviews", "offer"])
    await record_initial_stage(session, app, profile)
    await session.commit()
    return await build_detail(session, app)


@router.get("/{app_id}", response_model=ApplicationDetail)
async def get_application_detail(
    app_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    return await build_detail(session, await get_application(session, user_id, app_id))


@router.patch("/{app_id}", response_model=ApplicationDetail)
async def update_application(
    app_id: uuid.UUID,
    body: ApplicationUpdate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    data = body.model_dump(exclude_unset=True)
    if "company_name" in data:
        company = await company_by_name(session, user_id, data.pop("company_name"))
        app.company_id = company.id
    for key, value in data.items():
        setattr(app, key, value)
    if app.pay_min is not None and app.pay_max is not None and app.pay_min > app.pay_max:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "pay_min must not exceed pay_max")
    await session.commit()
    return await build_detail(session, app)


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_application(
    app_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    app = await get_application(session, user_id, app_id)
    app.archived_at = now_utc()
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{app_id}/stage", response_model=ApplicationDetail)
async def move_stage(
    app_id: uuid.UUID,
    body: StageChange,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    profile = await get_profile(session, user_id)
    await change_stage(session, app, profile, body.to, body.close_reason, body.note)
    await session.commit()
    return await build_detail(session, app)


@router.post("/{app_id}/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
async def add_note(
    app_id: uuid.UUID,
    body: NoteCreate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    note = Note(application_id=app.id, **body.model_dump())
    session.add(note)
    await session.commit()
    await session.refresh(note)
    return note


@router.post("/{app_id}/interviews", response_model=InterviewOut, status_code=status.HTTP_201_CREATED)
async def add_interview(
    app_id: uuid.UUID,
    body: InterviewCreate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    data = body.model_dump()
    if data["round"] is None:
        count = await session.scalar(select(func.count()).where(Interview.application_id == app.id))
        data["round"] = (count or 0) + 1
    interview = Interview(application_id=app.id, **data)
    session.add(interview)
    if app.stage in ("saved", "applied"):
        # Scheduling an interview moves the role forward.
        await change_stage(session, app, await get_profile(session, user_id), "interview")
    await session.commit()
    await session.refresh(interview)
    return interview


@router.put("/{app_id}/offer", response_model=OfferOut)
async def upsert_offer(
    app_id: uuid.UUID,
    body: OfferUpsert,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    offer = await session.get(Offer, app.id)
    if offer is None:
        offer = Offer(application_id=app.id)
        session.add(offer)
    for key, value in body.model_dump().items():
        setattr(offer, key, value)
    if app.stage != "offer" and app.stage != "closed":
        await change_stage(session, app, await get_profile(session, user_id), "offer")
    await session.flush()
    await sync_offer_deadline(session, app, offer)
    await session.commit()
    await session.refresh(offer)
    return offer


@router.post("/{app_id}/contacts", response_model=LinkedContact, status_code=status.HTTP_201_CREATED)
async def link_contact(
    app_id: uuid.UUID,
    body: ContactLinkCreate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    if body.contact_id:
        contact = await session.scalar(
            select(Contact).where(Contact.id == body.contact_id, Contact.user_id == user_id)
        )
        if contact is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Contact not found")
    else:
        assert body.contact is not None
        data = body.contact.model_dump()
        data["company_id"] = data["company_id"] or app.company_id
        contact = Contact(user_id=user_id, **data)
        session.add(contact)
        await session.flush()
    existing = await session.get(ApplicationContact, (app.id, contact.id))
    if existing:
        existing.relation = body.relation
    else:
        session.add(ApplicationContact(application_id=app.id, contact_id=contact.id, relation=body.relation))
    await session.commit()
    await session.refresh(contact)
    return LinkedContact(relation=body.relation, contact=ContactOut.model_validate(contact))


@router.delete("/{app_id}/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unlink_contact(
    app_id: uuid.UUID,
    contact_id: uuid.UUID,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    app = await get_application(session, user_id, app_id)
    link = await session.get(ApplicationContact, (app.id, contact_id))
    if link:
        await session.delete(link)
        await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
