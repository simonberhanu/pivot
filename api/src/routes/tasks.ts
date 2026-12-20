import { Hono } from 'hono'
import type { Task } from '../contract'
import { type AppEnv, type Deps, requireUser } from '../deps'
import { ApiError, notFound } from '../errors'
import { getAppRow, getProfile } from '../services/common'
import { buildPlanner } from '../services/planner'
import { TASK_COLUMNS, TASK_FROM, TASK_VISIBLE } from '../services/sql'
import { TASK_KINDS, TaskCreate, TaskUpdate, body, intParam, isUuid, oneOf } from '../validate'
import { setClause } from './applications'

export function taskRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('*', requireUser(deps))

  const one = async (uid: string, tid: string | undefined) => {
    if (!isUuid(tid)) throw notFound('Task')
    const [t] = await db.q<Task>(`select ${TASK_COLUMNS} ${TASK_FROM} where t.id = $1 and t.user_id = $2`, [tid, uid])
    if (!t) throw notFound('Task')
    return t
  }

  r.get('/tasks', async (c) => {
    const uid = c.get('user').id
    const where = ['t.user_id = $1', TASK_VISIBLE]
    const params: unknown[] = [uid]
    const add = (cond: (n: number) => string, v: unknown) => {
      params.push(v)
      where.push(cond(params.length))
    }
    const status = c.req.query('status') ?? 'open'
    if (status === 'open') where.push('t.completed_at is null')
    else if (status === 'done') where.push('t.completed_at is not null')
    else if (status !== 'all') throw new ApiError(422, 'status: open, done or all')
    const kind = oneOf(c.req.query('kind'), TASK_KINDS, 'kind')
    if (kind) add((n) => `t.kind = $${n}`, kind)
    const from = c.req.query('from')
    const to = c.req.query('to')
    if (from) add((n) => `t.due_on >= $${n}::date`, from)
    if (to) add((n) => `t.due_on <= $${n}::date`, to)
    const appId = c.req.query('application_id')
    if (appId) {
      if (!isUuid(appId)) throw new ApiError(422, 'application_id: not an id')
      add((n) => `t.application_id = $${n}`, appId)
    }
    return c.json(
      await db.q<Task>(
        `select ${TASK_COLUMNS} ${TASK_FROM} where ${where.join(' and ')}
          order by t.due_on nulls last, t.due_time nulls last, t.created_at`,
        params,
      ),
    )
  })

  r.post('/tasks', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, TaskCreate)
    if (b.application_id) await getAppRow(db, uid, b.application_id)
    if (b.interview_id) {
      const [iv] = await db.q<{ application_id: string }>('select application_id from interviews where id = $1', [b.interview_id])
      if (!iv || iv.application_id !== b.application_id) throw new ApiError(422, 'Interview does not belong to that role')
    }
    const [row] = await db.q<{ id: string }>(
      `insert into tasks (user_id, application_id, interview_id, title, kind, due_on, due_time, remind_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [uid, b.application_id ?? null, b.interview_id ?? null, b.title, b.kind, b.due_on ?? null, b.due_time ?? null, b.remind_at ?? null],
    )
    return c.json(await one(uid, row!.id), 201)
  })

  r.patch('/tasks/:id', async (c) => {
    const uid = c.get('user').id
    const task = await one(uid, c.req.param('id'))
    const b: Record<string, unknown> = { ...(await body(c, TaskUpdate)) }
    const parts: string[] = []
    const values: unknown[] = [task.id]
    if ('done' in b) {
      parts.push(b.done ? 'completed_at = coalesce(completed_at, now())' : 'completed_at = null')
      delete b.done
    }
    const set = setClause(b, ['title', 'kind', 'due_on', 'due_time', 'remind_at'], 2)
    if (set.sql) {
      parts.push(set.sql)
      values.push(...set.values)
    }
    if (parts.length) await db.q(`update tasks set ${parts.join(', ')} where id = $1 returning id`, values)
    return c.json(await one(uid, task.id))
  })

  r.delete('/tasks/:id', async (c) => {
    const task = await one(c.get('user').id, c.req.param('id'))
    await db.q('delete from tasks where id = $1 returning id', [task.id])
    return c.body(null, 204)
  })

  r.get('/planner', async (c) => {
    const uid = c.get('user').id
    const start = c.req.query('start') || null
    if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new ApiError(422, 'start: use YYYY-MM-DD')
    const days = intParam(c.req.query('days'), 'days', 1, 31) ?? 7
    return c.json(await buildPlanner(db, await getProfile(db, uid), start, days))
  })

  return r
}
