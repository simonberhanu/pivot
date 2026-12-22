-- Each person's own Adzuna API key, entered in the app. The API never sends app_key back.
create table job_search_accounts (
  user_id    text primary key references profiles (id) on delete cascade,
  app_id     text not null,
  app_key    text not null,
  country    text not null default 'us',
  updated_at timestamptz not null default now()
);
