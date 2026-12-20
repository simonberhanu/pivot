-- Pivot schema, version 0001.
-- Every row belongs to one user (profiles.id = the auth provider's user id, "sub").
-- Enumerations are text + CHECK so new values are a one-line migration.

create extension if not exists pg_trgm;

create table profiles (
  id             text primary key,
  display_name   text,
  headline       text,
  timezone       text not null default 'UTC',
  theme          text not null default 'neon-cobalt',
  follow_up_days int  not null default 7 check (follow_up_days between 1 and 60),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table companies (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null references profiles (id) on delete cascade,
  name           text not null,
  website        text,
  ats_provider   text check (ats_provider in ('greenhouse', 'lever', 'ashby')),
  ats_slug       text,
  followed       boolean not null default false,
  last_synced_at timestamptz,
  created_at     timestamptz not null default now(),
  unique (user_id, name)
);
create index companies_name_trgm on companies using gin (name gin_trgm_ops);

create table applications (
  id               uuid primary key default gen_random_uuid(),
  user_id          text not null references profiles (id) on delete cascade,
  company_id       uuid not null references companies (id),
  title            text not null,
  stage            text not null default 'saved'
                   check (stage in ('saved', 'applied', 'interview', 'offer', 'closed')),
  close_reason     text check (close_reason in ('rejected', 'withdrawn', 'declined', 'accepted', 'ghosted')),
  location         text,
  work_mode        text check (work_mode in ('remote', 'hybrid', 'onsite')),
  employment_type  text check (employment_type in ('full_time', 'part_time', 'contract', 'internship')),
  pay_min          integer,
  pay_max          integer,
  currency         text not null default 'USD',
  job_url          text,
  source           text,
  description_md   text,
  applied_on       date,
  follow_up_on     date,
  stage_changed_at timestamptz not null default now(),
  sort_order       double precision not null default 0,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (pay_min is null or pay_max is null or pay_min <= pay_max)
);
create index applications_user_stage on applications (user_id, stage, sort_order) where archived_at is null;
create index applications_title_trgm on applications using gin (title gin_trgm_ops);

create table stage_events (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications (id) on delete cascade,
  from_stage     text,
  to_stage       text not null,
  note           text,
  occurred_at    timestamptz not null default now()
);
create index stage_events_app on stage_events (application_id, occurred_at);

create table interviews (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications (id) on delete cascade,
  round          integer not null default 1,
  title          text not null,
  kind           text not null default 'video'
                 check (kind in ('phone', 'video', 'onsite', 'take_home', 'panel')),
  starts_at      timestamptz,
  duration_min   integer,
  location       text,
  status         text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  notes          text,
  created_at     timestamptz not null default now()
);
create index interviews_app_start on interviews (application_id, starts_at);

create table offers (
  application_id uuid primary key references applications (id) on delete cascade,
  base_salary    integer,
  currency       text not null default 'USD',
  bonus          text,
  equity         text,
  start_date     date,
  respond_by     date,
  status         text not null default 'pending' check (status in ('pending', 'negotiating', 'accepted', 'declined')),
  notes          text,
  updated_at     timestamptz not null default now()
);

create table contacts (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null references profiles (id) on delete cascade,
  company_id        uuid references companies (id) on delete set null,
  name              text not null,
  title             text,
  email             text,
  phone             text,
  linkedin_url      text,
  notes             text,
  last_contacted_on date,
  created_at        timestamptz not null default now()
);
create index contacts_user on contacts (user_id, name);

create table application_contacts (
  application_id uuid not null references applications (id) on delete cascade,
  contact_id     uuid not null references contacts (id) on delete cascade,
  relation       text not null default 'other'
                 check (relation in ('recruiter', 'hiring_manager', 'referrer', 'interviewer', 'other')),
  primary key (application_id, contact_id)
);

create table notes (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications (id) on delete cascade,
  body_md        text not null,
  pinned         boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index notes_app on notes (application_id, created_at);

-- Planner items, follow-ups and reminders. A reminder is a task with remind_at set.
create table tasks (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null references profiles (id) on delete cascade,
  application_id uuid references applications (id) on delete cascade,
  interview_id   uuid references interviews (id) on delete set null,
  title          text not null,
  kind           text not null default 'other' check (kind in ('prep', 'follow_up', 'deadline', 'other')),
  due_on         date,
  due_time       time,
  remind_at      timestamptz,
  completed_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index tasks_open on tasks (user_id, due_on) where completed_at is null;
create index tasks_app on tasks (application_id);

-- Finder: open roles pulled from followed companies' public job boards.
create table job_leads (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null references profiles (id) on delete cascade,
  company_id     uuid not null references companies (id) on delete cascade,
  external_id    text not null,
  title          text not null,
  location       text,
  work_mode      text check (work_mode in ('remote', 'hybrid', 'onsite')),
  pay_min        integer,
  pay_max        integer,
  currency       text,
  url            text,
  posted_at      timestamptz,
  status         text not null default 'new' check (status in ('new', 'dismissed', 'saved')),
  application_id uuid references applications (id) on delete set null,
  fetched_at     timestamptz not null default now(),
  unique (company_id, external_id)
);
create index job_leads_user on job_leads (user_id, status, posted_at desc);
