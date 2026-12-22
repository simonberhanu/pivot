import type { ApplicationCard, ApplicationDetail, Profile, Task } from '../contract'
import type { Db } from '../db'
import { ApiError, notFound } from '../errors'
import { type StageCtx, recordInitialStage } from './stages'
import { CARD_COLUMNS, CARD_FROM, DETAIL_EXTRA, TASK_COLUMNS, TASK_FROM } from './sql'

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const [p] = await db.q<Profile>(
    'select id, display_name, headline, timezone, theme, follow_up_days from profiles where id = $1',
    [userId],
  )
  if (!p) throw notFound('Profile')
  return p
}

/** The raw row; throws 404 unless the role is the user's and not archived. */
export async function getAppRow(db: Db, userId: string, appId: string) {
  const [a] = await db.q<{
    id: string
    stage: string
    company_id: string
    currency: string
    pay_max: number | null
    applied_on: string | null
    follow_up_on: string | null
  }>(
    `select id, stage, company_id, currency, pay_max, applied_on, follow_up_on
       from applications where id = $1 and user_id = $2 and archived_at is null`,
    [appId, userId],
  )
  if (!a) throw notFound('Application')
  return a
}

export async function cardsWhere(db: Db, where: string, params: unknown[], tail = ''): Promise<ApplicationCard[]> {
  return db.q<ApplicationCard>(`select ${CARD_COLUMNS} ${CARD_FROM} where ${where} ${tail}`, params)
}

export async function card(db: Db, appId: string): Promise<ApplicationCard> {
  const [c] = await cardsWhere(db, 'a.id = $1', [appId])
  if (!c) throw notFound('Application')
  return c
}

export async function detail(db: Db, userId: string, appId: string): Promise<ApplicationDetail> {
  const [d] = await db.q<Omit<ApplicationDetail, 'tasks'>>(
    `select ${CARD_COLUMNS}, ${DETAIL_EXTRA} ${CARD_FROM}
      where a.id = $1 and a.user_id = $2 and a.archived_at is null`,
    [appId, userId],
  )
  if (!d) throw notFound('Application')
  const tasks = await db.q<Task>(
    `select ${TASK_COLUMNS} ${TASK_FROM} where t.application_id = $1
      order by t.completed_at is not null, t.due_on nulls last, t.due_time nulls last, t.created_at`,
    [appId],
  )
  return { ...d, tasks }
}

/** Find a company by name (case-insensitive) or create it. */
export async function companyByName(db: Db, userId: string, name: string): Promise<string> {
  const clean = name.split(/\s+/).filter(Boolean).join(' ')
  // A data-modifying WITH must stay at the top level, so this builds its own JSON column.
  const [row] = await db.json<{ id: string }>(
    `with found as (select id from companies where user_id = $1 and lower(name) = lower($2)),
          made as (insert into companies (user_id, name) select $1, $2 where not exists (select 1 from found)
                   on conflict (user_id, name) do nothing returning id),
          r as (select id from found union all select id from made)
     select coalesce(json_agg(r), '[]')::text as j from r`,
    [userId, clean],
  )
  if (row) return row.id
  // Lost a race with another insert of the same name: read it back.
  const [again] = await db.q<{ id: string }>('select id from companies where user_id = $1 and lower(name) = lower($2)', [
    userId,
    clean,
  ])
  if (!again) throw new ApiError(500, 'Could not save the company')
  return again.id
}

/** Create a role in Saved from an import, a followed board or a job search. */
export async function insertSavedRole(ctx: StageCtx, f: Record<string, unknown>): Promise<string> {
  const [row] = await ctx.db.q<{ id: string }>(
    `insert into applications (user_id, company_id, title, stage, location, work_mode, employment_type,
       pay_min, pay_max, currency, job_url, source, description_md)
     values ($1, $2, $3, 'saved', $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
    [ctx.userId, f.company_id, f.title, f.location ?? null, f.work_mode ?? null, f.employment_type ?? null,
      f.pay_min ?? null, f.pay_max ?? null, f.currency ?? 'USD', f.job_url ?? null, f.source, f.description_md ?? null],
  )
  await recordInitialStage(ctx, row!.id, 'saved')
  return row!.id
}
