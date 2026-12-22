/** Stage changes all go through here, so history, follow-ups and offers stay consistent. */
import type { Db } from '../db'
import { ApiError } from '../errors'
import { addDays, todayIn } from './dates'

export const FOLLOW_UP_TITLE = 'Follow up on application'
export const RESPOND_TITLE = 'Respond to offer'

export interface StageCtx {
  db: Db
  userId: string
  timezone: string
  followUpDays: number
}

async function ensureOpenTask(ctx: StageCtx, appId: string, title: string, kind: string, dueOn: string | null) {
  const updated = await ctx.db.q(
    `update tasks set due_on = $3 where application_id = $1 and title = $2 and completed_at is null returning id`,
    [appId, title, dueOn],
  )
  if (!updated.length) {
    await ctx.db.q(
      `insert into tasks (user_id, application_id, title, kind, due_on) values ($1, $2, $3, $4, $5) returning id`,
      [ctx.userId, appId, title, kind, dueOn],
    )
  }
}

async function sideEffects(ctx: StageCtx, appId: string, stage: string, previous: string | null) {
  const today = todayIn(ctx.timezone)
  if (stage === 'applied') {
    const [a] = await ctx.db.q<{ follow_up_on: string }>(
      `update applications set
         applied_on = coalesce(applied_on, $2::date),
         follow_up_on = case when follow_up_on is null or follow_up_on < $2::date then $3::date else follow_up_on end
       where id = $1 returning follow_up_on`,
      [appId, today, addDays(today, ctx.followUpDays)],
    )
    await ensureOpenTask(ctx, appId, FOLLOW_UP_TITLE, 'follow_up', a!.follow_up_on)
  } else if (stage === 'offer') {
    await ctx.db.q(
      `insert into offers (application_id, currency, base_salary)
         select id, currency, pay_max from applications where id = $1
       on conflict (application_id) do nothing returning application_id`,
      [appId],
    )
    const [o] = await ctx.db.q<{ respond_by: string | null }>('select respond_by from offers where application_id = $1', [appId])
    if (o?.respond_by) await ensureOpenTask(ctx, appId, RESPOND_TITLE, 'deadline', o.respond_by)
  }
  if (previous === 'applied' && stage !== 'applied') {
    // Moving on (or out): the automatic follow-up is no longer needed.
    await ctx.db.q('delete from tasks where application_id = $1 and title = $2 and completed_at is null returning id', [
      appId,
      FOLLOW_UP_TITLE,
    ])
  }
}

export async function recordInitialStage(ctx: StageCtx, appId: string, stage: string) {
  await ctx.db.q('insert into stage_events (application_id, from_stage, to_stage) values ($1, null, $2) returning id', [
    appId,
    stage,
  ])
  await sideEffects(ctx, appId, stage, null)
}

export async function changeStage(
  ctx: StageCtx,
  appId: string,
  current: string,
  to: string,
  closeReason: string | null = null,
  note: string | null = null,
) {
  if (current === to) throw new ApiError(409, `Application is already ${to}`)
  await ctx.db.q(
    `update applications set stage = $2, close_reason = $3, stage_changed_at = now(), updated_at = now()
      where id = $1 returning id`,
    [appId, to, to === 'closed' ? closeReason : null],
  )
  await ctx.db.q(
    'insert into stage_events (application_id, from_stage, to_stage, note) values ($1, $2, $3, $4) returning id',
    [appId, current, to, note],
  )
  await sideEffects(ctx, appId, to, current)
}

export async function syncOfferDeadline(ctx: StageCtx, appId: string) {
  const [row] = await ctx.db.q<{ stage: string; respond_by: string | null }>(
    `select a.stage, o.respond_by from applications a join offers o on o.application_id = a.id where a.id = $1`,
    [appId],
  )
  if (row?.stage === 'offer' && row.respond_by) await ensureOpenTask(ctx, appId, RESPOND_TITLE, 'deadline', row.respond_by)
}
