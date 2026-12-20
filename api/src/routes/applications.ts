import { Hono } from 'hono'
import type { ApplicationCard, Interview, LinkedContact, Note, Offer } from '../contract'
import { type AppEnv, type Deps, requireUser, stageCtx } from '../deps'
import { ApiError, notFound } from '../errors'
import { card, cardsWhere, companyByName, detail, getAppRow } from '../services/common'
import { changeStage, recordInitialStage, syncOfferDeadline } from '../services/stages'
import {
  ApplicationCreate,
  ApplicationUpdate,
  ContactLink,
  InterviewCreate,
  NoteCreate,
  OfferUpsert,
  STAGES,
  StageChange,
  body,
  isUuid,
  oneOf,
} from '../validate'

const id = (raw: string | undefined) => {
  if (!isUuid(raw)) throw notFound('Application')
  return raw
}

/** UPDATE … SET built from the keys a PATCH actually sent. */
export function setClause(data: Record<string, unknown>, allowed: readonly string[], start = 1) {
  const keys = Object.keys(data).filter((k) => allowed.includes(k))
  return { sql: keys.map((k, i) => `${k} = $${start + i}`).join(', '), values: keys.map((k) => data[k]) }
}

const APP_FIELDS = [
  'title', 'location', 'work_mode', 'employment_type', 'pay_min', 'pay_max', 'currency', 'job_url',
  'source', 'description_md', 'applied_on', 'follow_up_on', 'sort_order', 'company_id',
] as const

export function applicationRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('*', requireUser(deps))

  r.get('/', async (c) => {
    const uid = c.get('user').id
    const stage = oneOf(c.req.query('stage'), STAGES, 'stage')
    const q = c.req.query('q')?.trim().slice(0, 100)
    const where = ['a.user_id = $1', 'a.archived_at is null']
    const params: unknown[] = [uid]
    if (stage) {
      params.push(stage)
      where.push(`a.stage = $${params.length}`)
    } else if (c.req.query('include_closed') !== 'true') where.push(`a.stage <> 'closed'`)
    if (q) {
      params.push(`%${q}%`)
      where.push(`(a.title ilike $${params.length} or c.name ilike $${params.length})`)
    }
    return c.json(await cardsWhere(db, where.join(' and '), params, 'order by a.stage_changed_at desc'))
  })

  r.post('/', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, ApplicationCreate)
    const companyId = await companyByName(db, uid, b.company_name)
    const [row] = await db.q<{ id: string }>(
      `insert into applications (user_id, company_id, title, stage, location, work_mode, employment_type,
         pay_min, pay_max, currency, job_url, source, description_md, applied_on, follow_up_on, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
         coalesce((select min(sort_order) from applications where user_id = $1 and stage = $4), 0) - 1)
       returning id`,
      [uid, companyId, b.title, b.stage, b.location ?? null, b.work_mode ?? null, b.employment_type ?? null,
        b.pay_min ?? null, b.pay_max ?? null, b.currency, b.job_url ?? null, b.source ?? null,
        b.description_md ?? null, b.applied_on ?? null, b.follow_up_on ?? null],
    )
    await recordInitialStage(await stageCtx(deps, uid), row!.id, b.stage)
    return c.json(await detail(db, uid, row!.id), 201)
  })

  r.get('/:id', async (c) => c.json(await detail(db, c.get('user').id, id(c.req.param('id')))))

  r.patch('/:id', async (c) => {
    const uid = c.get('user').id
    const appId = id(c.req.param('id'))
    await getAppRow(db, uid, appId)
    const b: Record<string, unknown> = { ...(await body(c, ApplicationUpdate)) }
    if (typeof b.company_name === 'string') b.company_id = await companyByName(db, uid, b.company_name)
    delete b.company_name
    const set = setClause(b, APP_FIELDS, 3)
    if (set.sql) {
      try {
        await db.q(`update applications set ${set.sql}, updated_at = now() where id = $1 and user_id = $2 returning id`, [
          appId, uid, ...set.values,
        ])
      } catch (e) {
        if (/check constraint/i.test((e as Error).message)) throw new ApiError(422, 'pay_min must not exceed pay_max')
        throw e
      }
    }
    return c.json(await detail(db, uid, appId))
  })

  r.delete('/:id', async (c) => {
    const uid = c.get('user').id
    const appId = id(c.req.param('id'))
    await getAppRow(db, uid, appId)
    await db.q('update applications set archived_at = now() where id = $1 returning id', [appId])
    return c.body(null, 204)
  })

  r.post('/:id/stage', async (c) => {
    const uid = c.get('user').id
    const appId = id(c.req.param('id'))
    const app = await getAppRow(db, uid, appId)
    const b = await body(c, StageChange)
    await changeStage(await stageCtx(deps, uid), appId, app.stage, b.to, b.close_reason ?? null, b.note ?? null)
    return c.json(await detail(db, uid, appId))
  })

  r.post('/:id/notes', async (c) => {
    const appId = id(c.req.param('id'))
    await getAppRow(db, c.get('user').id, appId)
    const b = await body(c, NoteCreate)
    const [note] = await db.q<Note>(
      `insert into notes (application_id, body_md, pinned) values ($1, $2, $3)
       returning id, body_md, pinned, created_at, updated_at`,
      [appId, b.body_md, b.pinned],
    )
    return c.json(note, 201)
  })

  r.post('/:id/interviews', async (c) => {
    const uid = c.get('user').id
    const appId = id(c.req.param('id'))
    const app = await getAppRow(db, uid, appId)
    const b = await body(c, InterviewCreate)
    const [iv] = await db.q<Interview>(
      `insert into interviews (application_id, round, title, kind, starts_at, duration_min, location, notes)
       values ($1, coalesce($2::int, (select count(*) + 1 from interviews where application_id = $1)::int), $3, $4, $5, $6, $7, $8)
       returning id, round, title, kind, starts_at, duration_min, location, status, notes`,
      [appId, b.round ?? null, b.title, b.kind, b.starts_at ?? null, b.duration_min ?? null, b.location ?? null, b.notes ?? null],
    )
    if (app.stage === 'saved' || app.stage === 'applied') {
      // Scheduling an interview moves the role forward.
      await changeStage(await stageCtx(deps, uid), appId, app.stage, 'interview')
    }
    return c.json(iv, 201)
  })

  r.put('/:id/offer', async (c) => {
    const uid = c.get('user').id
    const appId = id(c.req.param('id'))
    const app = await getAppRow(db, uid, appId)
    const b = await body(c, OfferUpsert)
    const [offer] = await db.q<Offer>(
      `insert into offers (application_id, base_salary, currency, bonus, equity, start_date, respond_by, status, notes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (application_id) do update set base_salary = excluded.base_salary, currency = excluded.currency,
         bonus = excluded.bonus, equity = excluded.equity, start_date = excluded.start_date,
         respond_by = excluded.respond_by, status = excluded.status, notes = excluded.notes, updated_at = now()
       returning base_salary, currency, bonus, equity, start_date, respond_by, status, notes`,
      [appId, b.base_salary ?? null, b.currency, b.bonus ?? null, b.equity ?? null, b.start_date ?? null,
        b.respond_by ?? null, b.status, b.notes ?? null],
    )
    const ctx = await stageCtx(deps, uid)
    if (app.stage !== 'offer' && app.stage !== 'closed') await changeStage(ctx, appId, app.stage, 'offer')
    await syncOfferDeadline(ctx, appId)
    return c.json(offer)
  })

  r.post('/:id/contacts', async (c) => {
    const uid = c.get('user').id
    const appId = id(c.req.param('id'))
    const app = await getAppRow(db, uid, appId)
    const b = await body(c, ContactLink)
    let contactId = b.contact_id ?? null
    if (contactId) {
      const [found] = await db.q('select id from contacts where id = $1 and user_id = $2', [contactId, uid])
      if (!found) throw notFound('Contact')
    } else {
      const ct = b.contact!
      const [made] = await db.q<{ id: string }>(
        `insert into contacts (user_id, company_id, name, title, email, phone, linkedin_url, notes, last_contacted_on)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [uid, ct.company_id ?? app.company_id, ct.name, ct.title ?? null, ct.email ?? null, ct.phone ?? null,
          ct.linkedin_url ?? null, ct.notes ?? null, ct.last_contacted_on ?? null],
      )
      contactId = made!.id
    }
    await db.q(
      `insert into application_contacts (application_id, contact_id, relation) values ($1, $2, $3)
       on conflict (application_id, contact_id) do update set relation = excluded.relation returning contact_id`,
      [appId, contactId, b.relation],
    )
    const d = await detail(db, uid, appId)
    return c.json<LinkedContact>(d.contacts.find((x) => x.contact.id === contactId)!, 201)
  })

  r.delete('/:id/contacts/:contactId', async (c) => {
    const appId = id(c.req.param('id'))
    await getAppRow(db, c.get('user').id, appId)
    const contactId = c.req.param('contactId')
    if (isUuid(contactId)) {
      await db.q('delete from application_contacts where application_id = $1 and contact_id = $2 returning contact_id', [
        appId, contactId,
      ])
    }
    return c.body(null, 204)
  })

  return r
}

export const cardOf = (deps: Deps, appId: string): Promise<ApplicationCard> => card(deps.db, appId)
