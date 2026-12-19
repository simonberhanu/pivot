import datetime as dt
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import current_user
from ..db import get_session
from ..models import Application, Company, JobLead
from ..schemas import (
    ApplicationCard,
    CompanyCreate,
    CompanyOut,
    CompanyUpdate,
    ImportRequest,
    ImportResult,
    LeadList,
    LeadOut,
    RefreshResult,
    WorkMode,
)
from ..services import ats
from ..services.common import card, company_by_name, get_profile, now_utc
from ..services.importer import FetchError, import_from_url
from ..services.stages import record_initial_stage

router = APIRouter(tags=["finder"])

NEW_FOR = dt.timedelta(days=3)


def _lead_out(lead: JobLead, now: dt.datetime) -> LeadOut:
    out = LeadOut.model_validate(lead)
    out.is_new = lead.status == "new" and lead.posted_at is not None and now - lead.posted_at <= NEW_FOR
    return out


async def _save_as_application(session: AsyncSession, user_id: str, **fields) -> Application:
    profile = await get_profile(session, user_id)
    app = Application(user_id=user_id, stage="saved", **fields)
    session.add(app)
    await session.flush()
    await session.refresh(app, attribute_names=["company", "interviews", "offer"])
    await record_initial_stage(session, app, profile)
    return app


# ---------- import from a link ----------


@router.post("/finder/import", response_model=ImportResult)
async def import_link(
    body: ImportRequest, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    try:
        draft = await import_from_url(str(body.url))
    except FetchError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    result = ImportResult(draft=draft)
    if body.save:
        if not draft.title or not draft.company_name:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "Couldn't find a job title on that page; add it by hand"
            )
        company = await company_by_name(session, user_id, draft.company_name)
        app = await _save_as_application(
            session,
            user_id,
            company_id=company.id,
            title=draft.title,
            location=draft.location,
            work_mode=draft.work_mode,
            employment_type=draft.employment_type,
            pay_min=draft.pay_min,
            pay_max=draft.pay_max if (draft.pay_min or 0) <= (draft.pay_max or 0) else None,
            currency=draft.currency or "USD",
            job_url=draft.job_url,
            source="import",
            description_md=draft.description_md,
        )
        await session.commit()
        result.application = card(app)
    return result


# ---------- leads from followed companies ----------


@router.get("/finder/leads", response_model=LeadList)
async def list_leads(
    q: str | None = Query(default=None, max_length=100),
    work_mode: WorkMode | None = None,
    min_pay: int | None = Query(default=None, ge=0),
    posted_within_days: int | None = Query(default=None, ge=1, le=365),
    include_dismissed: bool = False,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    stmt = select(JobLead).join(JobLead.company).where(JobLead.user_id == user_id, Company.followed.is_(True))
    if not include_dismissed:
        stmt = stmt.where(JobLead.status != "dismissed")
    if q:
        like = f"%{q}%"
        stmt = stmt.where(
            or_(JobLead.title.ilike(like), Company.name.ilike(like), JobLead.location.ilike(like))
        )
    if work_mode:
        stmt = stmt.where(JobLead.work_mode == work_mode)
    if min_pay:
        stmt = stmt.where(func.coalesce(JobLead.pay_max, JobLead.pay_min) >= min_pay)
    if posted_within_days:
        stmt = stmt.where(JobLead.posted_at >= now_utc() - dt.timedelta(days=posted_within_days))
    stmt = stmt.order_by(JobLead.posted_at.desc().nulls_last()).limit(200)
    leads = (await session.scalars(stmt)).unique()

    followed = await session.scalar(
        select(func.count())
        .select_from(Company)
        .where(Company.user_id == user_id, Company.followed.is_(True))
    )
    synced = await session.scalar(
        select(func.max(Company.last_synced_at)).where(Company.user_id == user_id, Company.followed.is_(True))
    )
    now = now_utc()
    return LeadList(
        followed_companies=followed or 0, last_synced_at=synced, leads=[_lead_out(x, now) for x in leads]
    )


async def _lead(session: AsyncSession, user_id: str, lead_id: uuid.UUID) -> JobLead:
    lead = await session.scalar(select(JobLead).where(JobLead.id == lead_id, JobLead.user_id == user_id))
    if lead is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lead not found")
    return lead


@router.post("/finder/leads/{lead_id}/save", response_model=ApplicationCard)
async def save_lead(
    lead_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    lead = await _lead(session, user_id, lead_id)
    if lead.application_id:
        app = await session.get(Application, lead.application_id)
        if app and app.archived_at is None:
            return card(app)
    app = await _save_as_application(
        session,
        user_id,
        company_id=lead.company_id,
        title=lead.title,
        location=lead.location,
        work_mode=lead.work_mode,
        pay_min=lead.pay_min,
        pay_max=lead.pay_max,
        currency=lead.currency or "USD",
        job_url=lead.url,
        source="finder",
    )
    lead.status = "saved"
    lead.application_id = app.id
    await session.commit()
    return card(app)


@router.post("/finder/leads/{lead_id}/unsave", response_model=LeadOut)
async def unsave_lead(
    lead_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    """Undo a save: archives the Saved application if it never moved past Saved."""
    lead = await _lead(session, user_id, lead_id)
    if lead.application_id:
        app = await session.get(Application, lead.application_id)
        if app and app.stage == "saved":
            app.archived_at = now_utc()
    lead.status = "new"
    lead.application_id = None
    await session.commit()
    return _lead_out(lead, now_utc())


@router.post("/finder/leads/{lead_id}/dismiss", response_model=LeadOut)
async def dismiss_lead(
    lead_id: uuid.UUID, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    lead = await _lead(session, user_id, lead_id)
    lead.status = "dismissed"
    await session.commit()
    return _lead_out(lead, now_utc())


@router.post("/finder/refresh", response_model=RefreshResult)
async def refresh_leads(user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)):
    companies = (
        await session.scalars(
            select(Company).where(
                Company.user_id == user_id,
                Company.followed.is_(True),
                Company.ats_provider.is_not(None),
                Company.ats_slug.is_not(None),
            )
        )
    ).all()
    new_total, errors = 0, []
    for company in companies:
        try:
            drafts = await ats.fetch_board(company.ats_provider, company.ats_slug)  # type: ignore[arg-type]
        except Exception as exc:  # one broken board must not stop the rest
            errors.append(f"{company.name}: {exc.__class__.__name__}")
            continue
        for d in drafts:
            stmt = (
                insert(JobLead)
                .values(user_id=user_id, company_id=company.id, **d.__dict__)
                .on_conflict_do_nothing(index_elements=["company_id", "external_id"])
                .returning(JobLead.id)
            )
            if (await session.execute(stmt)).first():
                new_total += 1
        company.last_synced_at = now_utc()
    await session.commit()
    return RefreshResult(companies=len(companies), new_leads=new_total, errors=errors)


# ---------- companies ----------


@router.get("/companies", response_model=list[CompanyOut])
async def list_companies(
    followed: bool | None = None,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    stmt = select(Company).where(Company.user_id == user_id).order_by(Company.name)
    if followed is not None:
        stmt = stmt.where(Company.followed.is_(followed))
    return (await session.scalars(stmt)).all()


@router.post("/companies", response_model=CompanyOut, status_code=status.HTTP_201_CREATED)
async def create_company(
    body: CompanyCreate, user_id: str = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    company = await company_by_name(session, user_id, body.name)
    for key, value in body.model_dump(exclude={"name"}, exclude_unset=True).items():
        setattr(company, key, value)
    await session.commit()
    await session.refresh(company)
    return company


@router.patch("/companies/{company_id}", response_model=CompanyOut)
async def update_company(
    company_id: uuid.UUID,
    body: CompanyUpdate,
    user_id: str = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    company = await session.scalar(
        select(Company).where(Company.id == company_id, Company.user_id == user_id)
    )
    if company is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(company, key, value)
    await session.commit()
    await session.refresh(company)
    return company
