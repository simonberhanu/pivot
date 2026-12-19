"""Request and response models. FastAPI turns these into the OpenAPI schema the web app's types come from."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, model_validator

Stage = Literal["saved", "applied", "interview", "offer", "closed"]
CloseReason = Literal["rejected", "withdrawn", "declined", "accepted", "ghosted"]
WorkMode = Literal["remote", "hybrid", "onsite"]
EmploymentType = Literal["full_time", "part_time", "contract", "internship"]
InterviewKind = Literal["phone", "video", "onsite", "take_home", "panel"]
InterviewStatus = Literal["scheduled", "completed", "cancelled"]
OfferStatus = Literal["pending", "negotiating", "accepted", "declined"]
TaskKind = Literal["prep", "follow_up", "deadline", "other"]
Relation = Literal["recruiter", "hiring_manager", "referrer", "interviewer", "other"]
AtsProvider = Literal["greenhouse", "lever", "ashby"]
Theme = Literal["dark", "light", "neon-cobalt", "neon-synth", "neon-signal", "neon-acid"]


class Model(BaseModel):
    # Response fields with defaults are always present, so mark them required in the OpenAPI schema.
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class Out(Model):
    model_config = ConfigDict(from_attributes=True, json_schema_serialization_defaults_required=True)


# ---------- profile ----------


class ProfileOut(Out):
    id: str
    display_name: str | None
    headline: str | None
    timezone: str
    theme: Theme
    follow_up_days: int


class ProfileUpdate(Model):
    display_name: str | None = None
    headline: str | None = None
    timezone: str | None = None
    theme: Theme | None = None
    follow_up_days: int | None = Field(default=None, ge=1, le=60)


# ---------- companies ----------


class CompanyRef(Out):
    id: uuid.UUID
    name: str


class CompanyOut(CompanyRef):
    website: str | None
    ats_provider: AtsProvider | None
    ats_slug: str | None
    followed: bool
    last_synced_at: dt.datetime | None


class CompanyCreate(Model):
    name: str = Field(min_length=1, max_length=200)
    website: str | None = None
    ats_provider: AtsProvider | None = None
    ats_slug: str | None = Field(default=None, max_length=120, pattern=r"^[A-Za-z0-9._-]+$")
    followed: bool = False


class CompanyUpdate(Model):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    website: str | None = None
    ats_provider: AtsProvider | None = None
    ats_slug: str | None = Field(default=None, max_length=120, pattern=r"^[A-Za-z0-9._-]+$")
    followed: bool | None = None


# ---------- interviews / offers ----------


class InterviewOut(Out):
    id: uuid.UUID
    round: int
    title: str
    kind: InterviewKind
    starts_at: dt.datetime | None
    duration_min: int | None
    location: str | None
    status: InterviewStatus
    notes: str | None


class InterviewCreate(Model):
    round: int | None = Field(default=None, ge=1, le=20)
    title: str = Field(min_length=1, max_length=200)
    kind: InterviewKind = "video"
    starts_at: dt.datetime | None = None
    duration_min: int | None = Field(default=None, ge=5, le=600)
    location: str | None = None
    notes: str | None = None


class InterviewUpdate(Model):
    round: int | None = Field(default=None, ge=1, le=20)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    kind: InterviewKind | None = None
    starts_at: dt.datetime | None = None
    duration_min: int | None = Field(default=None, ge=5, le=600)
    location: str | None = None
    status: InterviewStatus | None = None
    notes: str | None = None


class OfferOut(Out):
    base_salary: int | None
    currency: str
    bonus: str | None
    equity: str | None
    start_date: dt.date | None
    respond_by: dt.date | None
    status: OfferStatus
    notes: str | None


class OfferUpsert(Model):
    base_salary: int | None = Field(default=None, ge=0)
    currency: str = "USD"
    bonus: str | None = None
    equity: str | None = None
    start_date: dt.date | None = None
    respond_by: dt.date | None = None
    status: OfferStatus = "pending"
    notes: str | None = None


# ---------- applications ----------


class ApplicationCard(Out):
    id: uuid.UUID
    title: str
    stage: Stage
    close_reason: CloseReason | None
    company: CompanyRef
    location: str | None
    work_mode: WorkMode | None
    pay_min: int | None
    pay_max: int | None
    currency: str
    source: str | None
    applied_on: dt.date | None
    follow_up_on: dt.date | None
    stage_changed_at: dt.datetime
    days_in_stage: int
    next_interview: InterviewOut | None = None
    offer: OfferOut | None = None


class NoteOut(Out):
    id: uuid.UUID
    body_md: str
    pinned: bool
    created_at: dt.datetime
    updated_at: dt.datetime


class NoteCreate(Model):
    body_md: str = Field(min_length=1, max_length=20_000)
    pinned: bool = False


class NoteUpdate(Model):
    body_md: str | None = Field(default=None, min_length=1, max_length=20_000)
    pinned: bool | None = None


class ContactOut(Out):
    id: uuid.UUID
    name: str
    title: str | None
    email: str | None
    phone: str | None
    linkedin_url: str | None
    notes: str | None
    last_contacted_on: dt.date | None
    company: CompanyRef | None = None


class LinkedContact(Model):
    relation: Relation
    contact: ContactOut


class ContactCreate(Model):
    name: str = Field(min_length=1, max_length=200)
    title: str | None = None
    email: str | None = None
    phone: str | None = None
    linkedin_url: str | None = None
    notes: str | None = None
    last_contacted_on: dt.date | None = None
    company_id: uuid.UUID | None = None


class ContactUpdate(Model):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    title: str | None = None
    email: str | None = None
    phone: str | None = None
    linkedin_url: str | None = None
    notes: str | None = None
    last_contacted_on: dt.date | None = None


class ContactLinkCreate(Model):
    """Link an existing contact (contact_id) or create one on the fly (contact)."""

    relation: Relation = "other"
    contact_id: uuid.UUID | None = None
    contact: ContactCreate | None = None

    @model_validator(mode="after")
    def one_of(self) -> ContactLinkCreate:
        if (self.contact_id is None) == (self.contact is None):
            raise ValueError("Give exactly one of contact_id or contact")
        return self


class StageEventOut(Out):
    from_stage: Stage | None
    to_stage: Stage
    note: str | None
    occurred_at: dt.datetime


class AppRef(Model):
    id: uuid.UUID
    title: str
    company_name: str
    stage: Stage


class TaskOut(Model):
    id: uuid.UUID
    title: str
    kind: TaskKind
    due_on: dt.date | None
    due_time: dt.time | None
    remind_at: dt.datetime | None
    completed_at: dt.datetime | None
    interview_id: uuid.UUID | None
    application: AppRef | None


class TaskCreate(Model):
    title: str = Field(min_length=1, max_length=300)
    kind: TaskKind = "other"
    due_on: dt.date | None = None
    due_time: dt.time | None = None
    remind_at: dt.datetime | None = None
    application_id: uuid.UUID | None = None
    interview_id: uuid.UUID | None = None


class TaskUpdate(Model):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    kind: TaskKind | None = None
    due_on: dt.date | None = None
    due_time: dt.time | None = None
    remind_at: dt.datetime | None = None
    done: bool | None = None


class ApplicationDetail(ApplicationCard):
    employment_type: EmploymentType | None
    job_url: str | None
    description_md: str | None
    created_at: dt.datetime
    interviews: list[InterviewOut]
    notes: list[NoteOut]
    contacts: list[LinkedContact]
    tasks: list[TaskOut]
    stage_history: list[StageEventOut]


class ApplicationCreate(Model):
    title: str = Field(min_length=1, max_length=200)
    company_name: str = Field(min_length=1, max_length=200)
    stage: Stage = "saved"
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    pay_min: int | None = Field(default=None, ge=0)
    pay_max: int | None = Field(default=None, ge=0)
    currency: str = "USD"
    job_url: str | None = None
    source: str | None = None
    description_md: str | None = None
    applied_on: dt.date | None = None
    follow_up_on: dt.date | None = None

    @model_validator(mode="after")
    def pay_order(self) -> ApplicationCreate:
        if self.pay_min is not None and self.pay_max is not None and self.pay_min > self.pay_max:
            raise ValueError("pay_min must not exceed pay_max")
        if self.stage == "closed":
            raise ValueError("Create the application first, then close it with a close reason")
        return self


class ApplicationUpdate(Model):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    company_name: str | None = Field(default=None, min_length=1, max_length=200)
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    pay_min: int | None = Field(default=None, ge=0)
    pay_max: int | None = Field(default=None, ge=0)
    currency: str | None = None
    job_url: str | None = None
    source: str | None = None
    description_md: str | None = None
    applied_on: dt.date | None = None
    follow_up_on: dt.date | None = None
    sort_order: float | None = None


class StageChange(Model):
    to: Stage
    close_reason: CloseReason | None = None
    note: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def reason_when_closing(self) -> StageChange:
        if self.to == "closed" and self.close_reason is None:
            raise ValueError("close_reason is required when closing an application")
        if self.to != "closed" and self.close_reason is not None:
            raise ValueError("close_reason only applies when closing")
        return self


# ---------- aggregates ----------


class StageCounts(Model):
    saved: int = 0
    applied: int = 0
    interview: int = 0
    offer: int = 0
    closed: int = 0


class PipelineGroups(Model):
    interview: list[ApplicationCard]
    offer: list[ApplicationCard]
    applied: list[ApplicationCard]
    saved: list[ApplicationCard]


class PipelineOut(Model):
    today: dt.date
    counts: StageCounts
    groups: PipelineGroups
    upcoming: list[TaskOut]


class PlannerItem(Model):
    type: Literal["task", "interview"]
    id: uuid.UUID
    title: str
    kind: Literal["prep", "follow_up", "deadline", "other", "interview"]
    date: dt.date
    time: dt.time | None
    done: bool
    application: AppRef | None
    detail: str | None = None


class PlannerDay(Model):
    date: dt.date
    items: list[PlannerItem]


class PlannerOut(Model):
    today: dt.date
    start: dt.date
    end: dt.date
    overdue: list[PlannerItem]
    days: list[PlannerDay]
    completed_this_week: int


# ---------- finder ----------


class LeadOut(Out):
    id: uuid.UUID
    title: str
    company: CompanyRef
    location: str | None
    work_mode: WorkMode | None
    pay_min: int | None
    pay_max: int | None
    currency: str | None
    url: str | None
    posted_at: dt.datetime | None
    status: Literal["new", "dismissed", "saved"]
    application_id: uuid.UUID | None
    is_new: bool = False


class LeadList(Model):
    followed_companies: int
    last_synced_at: dt.datetime | None
    leads: list[LeadOut]


class ImportRequest(Model):
    url: HttpUrl
    save: bool = True


class JobDraft(Model):
    title: str | None = None
    company_name: str | None = None
    location: str | None = None
    work_mode: WorkMode | None = None
    employment_type: EmploymentType | None = None
    pay_min: int | None = None
    pay_max: int | None = None
    currency: str | None = None
    description_md: str | None = None
    job_url: str
    posted_at: dt.datetime | None = None


class ImportResult(Model):
    draft: JobDraft
    application: ApplicationCard | None = None


class RefreshResult(Model):
    companies: int
    new_leads: int
    errors: list[str]


class SearchOut(Model):
    applications: list[ApplicationCard]
    contacts: list[ContactOut]
