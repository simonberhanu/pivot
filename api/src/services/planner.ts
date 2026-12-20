/** Planner: tasks plus scheduled interviews, grouped by day in the user's time zone. */
import type { AppRef, Planner, PlannerItem, Profile } from '../contract'
import type { Db } from '../db'
import { addDays, todayIn, validZone } from './dates'
import { TASK_FROM, TASK_VISIBLE } from './sql'

const KIND_LABEL: Record<string, string> = {
  phone: 'phone',
  video: 'video',
  onsite: 'onsite',
  take_home: 'take-home',
  panel: 'panel',
}

const TASK_ITEM = `
  'task' as type, t.id, t.title, t.kind, t.due_on as date, t.due_time as time, t.completed_at is not null as done,
  case when ta.id is null then null else json_build_object('id', ta.id, 'title', ta.title, 'company_name', tc.name, 'stage', ta.stage) end as application,
  null::text as detail`

function sortItems(items: PlannerItem[]): PlannerItem[] {
  const k = (i: PlannerItem) => `${i.done ? 1 : 0}${i.time ? '0' + i.time : '1'}${i.title}`
  return items.sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0))
}

export async function buildPlanner(db: Db, profile: Profile, start: string | null, days: number): Promise<Planner> {
  const tz = validZone(profile.timezone)
  const today = todayIn(tz)
  const from = start ?? today
  const to = addDays(from, days - 1)

  const tasks = await db.q<PlannerItem>(
    `select ${TASK_ITEM} ${TASK_FROM}
      where t.user_id = $1 and t.due_on between $2::date and $3::date and ${TASK_VISIBLE}`,
    [profile.id, from, to],
  )
  const interviews = await db.q<PlannerItem & { round: number; ikind: string; duration_min: number | null }>(
    `select 'interview' as type, i.id, i.title, 'interview' as kind,
            (i.starts_at at time zone $4)::date as date,
            to_char(i.starts_at at time zone $4, 'HH24:MI:00') as time,
            i.status = 'completed' as done,
            json_build_object('id', a.id, 'title', a.title, 'company_name', c.name, 'stage', a.stage) as application,
            i.round, i.kind as ikind, i.duration_min
       from interviews i join applications a on a.id = i.application_id join companies c on c.id = a.company_id
      where a.user_id = $1 and a.archived_at is null and a.stage <> 'closed' and i.status <> 'cancelled'
        and i.starts_at >= ($2::date::timestamp at time zone $4)
        and i.starts_at < (($3::date + 1)::timestamp at time zone $4)`,
    [profile.id, from, to, tz],
  )

  const byDay = new Map<string, PlannerItem[]>()
  const push = (i: PlannerItem) => byDay.set(i.date, [...(byDay.get(i.date) ?? []), i])
  tasks.forEach(push)
  for (const i of interviews) {
    let detail = `Round ${i.round} · ${KIND_LABEL[i.ikind] ?? i.ikind}`
    if (i.duration_min) detail += ` · ${i.duration_min}m`
    push({ type: 'interview', id: i.id, title: i.title, kind: 'interview', date: i.date, time: i.time, done: i.done, application: i.application as AppRef, detail })
  }

  const overdue = await db.q<PlannerItem>(
    `select ${TASK_ITEM} ${TASK_FROM}
      where t.user_id = $1 and t.completed_at is null and t.due_on < $2::date and ${TASK_VISIBLE}`,
    [profile.id, today],
  )
  const [done] = await db.q<{ n: number }>(
    `select count(*)::int as n from tasks where user_id = $1 and completed_at >= now() - interval '7 days'`,
    [profile.id],
  )

  return {
    today,
    start: from,
    end: to,
    overdue: sortItems(overdue),
    days: [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, items]) => ({ date, items: sortItems(items) })),
    completed_this_week: done?.n ?? 0,
  }
}
