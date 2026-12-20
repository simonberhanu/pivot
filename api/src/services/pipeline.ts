/** The home screen in one call: stage counts, grouped cards and the upcoming checklist. */
import type { ApplicationCard, Pipeline, Profile, Task } from '../contract'
import type { Db } from '../db'
import { cardsWhere } from './common'
import { addDays, todayIn } from './dates'
import { TASK_COLUMNS, TASK_FROM, TASK_VISIBLE } from './sql'

const GROUP_LIMIT = 20
const UPCOMING_LIMIT = 5
const FAR = '9999-12-31'

function sortKey(c: ApplicationCard): string {
  if (c.stage === 'interview') return c.next_interview?.starts_at ? new Date(c.next_interview.starts_at).toISOString() : FAR
  if (c.stage === 'offer') return c.offer?.respond_by ?? FAR
  if (c.stage === 'applied') return c.follow_up_on ?? FAR
  return String(1e15 - new Date(c.stage_changed_at).getTime()).padStart(16, '0') // newest first
}

export async function buildPipeline(db: Db, profile: Profile, workMode: string | null): Promise<Pipeline> {
  const where = ['a.user_id = $1', 'a.archived_at is null']
  const params: unknown[] = [profile.id]
  if (workMode) {
    params.push(workMode)
    where.push(`a.work_mode = $${params.length}`)
  }
  const countRows = await db.q<{ stage: keyof Pipeline['counts']; n: number }>(
    `select a.stage, count(*)::int as n from applications a where ${where.join(' and ')} group by a.stage`,
    params,
  )
  const counts = { saved: 0, applied: 0, interview: 0, offer: 0, closed: 0 }
  for (const r of countRows) counts[r.stage] = r.n

  const cards = await cardsWhere(db, `${where.join(' and ')} and a.stage <> 'closed'`, params, 'order by a.sort_order, a.stage_changed_at desc')
  const groups: Pipeline['groups'] = { interview: [], offer: [], applied: [], saved: [] }
  for (const c of cards) groups[c.stage as keyof Pipeline['groups']].push(c)
  for (const k of Object.keys(groups) as (keyof Pipeline['groups'])[]) {
    groups[k] = groups[k].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0)).slice(0, GROUP_LIMIT)
  }

  const today = todayIn(profile.timezone)
  const upcoming = await db.q<Task>(
    `select ${TASK_COLUMNS} ${TASK_FROM}
      where t.user_id = $1 and t.completed_at is null and t.due_on is not null and t.due_on <= $2::date and ${TASK_VISIBLE}
      order by t.due_on, t.due_time nulls last, t.created_at limit ${UPCOMING_LIMIT}`,
    [profile.id, addDays(today, 14)],
  )
  return { today, counts, groups, upcoming }
}
