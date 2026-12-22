import { Hono } from 'hono'
import type { ApplicationCard, Company, ImportResult, Lead, LeadList, RefreshResult } from '../contract'
import { type AppEnv, type Deps, requireUser, stageCtx } from '../deps'
import { ApiError, notFound } from '../errors'
import { fetchBoard } from '../services/ats'
import { card, companyByName } from '../services/common'
import { FetchError, importFromUrl } from '../services/importer'
import { importLinkedIn, isLinkedIn } from '../services/linkedin'
import { LEAD_COLUMNS } from '../services/sql'
import { recordInitialStage } from '../services/stages'
import { CompanyCreate, CompanyUpdate, ImportRequest, WORK_MODES, body, intParam, isUuid, oneOf } from '../validate'
import { setClause } from './applications'

const COMPANY_COLS = 'id, name, website, ats_provider, ats_slug, followed, last_synced_at'

export function finderRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('*', requireUser(deps))

  async function saveAsApplication(uid: string, f: Record<string, unknown>): Promise<ApplicationCard> {
    const [row] = await db.q<{ id: string }>(
      `insert into applications (user_id, company_id, title, stage, location, work_mode, employment_type,
         pay_min, pay_max, currency, job_url, source, description_md)
       values ($1, $2, $3, 'saved', $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [uid, f.company_id, f.title, f.location ?? null, f.work_mode ?? null, f.employment_type ?? null,
        f.pay_min ?? null, f.pay_max ?? null, f.currency ?? 'USD', f.job_url ?? null, f.source, f.description_md ?? null],
    )
    await recordInitialStage(await stageCtx(deps, uid), row!.id, 'saved')
    return card(db, row!.id)
  }

  r.post('/finder/import', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, ImportRequest)
    const opts = {
      fetchImpl: deps.fetch,
      timeoutMs: deps.settings.fetchTimeoutMs,
      maxBytes: deps.settings.fetchMaxBytes,
      resolve: deps.resolve,
    }
    const linkedin = isLinkedIn(b.url)
    const result: ImportResult = await (async () => {
      try {
        if (!linkedin) return { draft: await importFromUrl(b.url, opts), application: null, needs_details: null }
        const { draft, problem } = await importLinkedIn(b.url, opts)
        return { draft, application: null, needs_details: problem }
      } catch (e) {
        if (e instanceof FetchError) throw new ApiError(422, e.message)
        throw e
      }
    })()
    const { draft } = result
    if (b.save) {
      // Pasting the same job twice opens the role you already have.
      const [have] = await db.q<{ id: string }>(
        'select id from applications where user_id = $1 and job_url = $2 and archived_at is null order by created_at limit 1',
        [uid, draft.job_url],
      )
      if (have) return c.json<ImportResult>({ ...result, application: await card(db, have.id), needs_details: null })
      if (result.needs_details) return c.json(result)
      if (!draft.title || !draft.company_name) throw new ApiError(422, "Couldn't find a job title on that page; add it by hand")
      const companyId = await companyByName(db, uid, draft.company_name)
      result.application = await saveAsApplication(uid, {
        ...draft,
        company_id: companyId,
        pay_max: (draft.pay_min ?? 0) <= (draft.pay_max ?? 0) ? draft.pay_max : null,
        source: linkedin ? 'linkedin' : 'import',
      })
    }
    return c.json(result)
  })

  r.get('/finder/leads', async (c) => {
    const uid = c.get('user').id
    const where = ['l.user_id = $1', 'c.followed']
    const params: unknown[] = [uid]
    const add = (cond: (n: number) => string, v: unknown) => {
      params.push(v)
      where.push(cond(params.length))
    }
    if (c.req.query('include_dismissed') !== 'true') where.push(`l.status <> 'dismissed'`)
    const q = c.req.query('q')?.trim().slice(0, 100)
    if (q) add((n) => `(l.title ilike $${n} or c.name ilike $${n} or l.location ilike $${n})`, `%${q}%`)
    const mode = oneOf(c.req.query('work_mode'), WORK_MODES, 'work_mode')
    if (mode) add((n) => `l.work_mode = $${n}`, mode)
    const minPay = intParam(c.req.query('min_pay'), 'min_pay', 0, 100_000_000)
    if (minPay) add((n) => `coalesce(l.pay_max, l.pay_min) >= $${n}`, minPay)
    const within = intParam(c.req.query('posted_within_days'), 'posted_within_days', 1, 365)
    if (within) add((n) => `l.posted_at >= now() - ($${n}::int * interval '1 day')`, within)

    const leads = await db.q<Lead>(
      `select ${LEAD_COLUMNS} from job_leads l join companies c on c.id = l.company_id
        where ${where.join(' and ')} order by l.posted_at desc nulls last limit 200`,
      params,
    )
    const [meta] = await db.q<{ n: number; synced: string | null }>(
      `select count(*)::int as n, max(last_synced_at) as synced from companies where user_id = $1 and followed`,
      [uid],
    )
    return c.json<LeadList>({ followed_companies: meta?.n ?? 0, last_synced_at: meta?.synced ?? null, leads })
  })

  const lead = async (uid: string, lid: string | undefined) => {
    if (!isUuid(lid)) throw notFound('Lead')
    const [l] = await db.q<Lead & { company_id: string }>(
      `select ${LEAD_COLUMNS}, l.company_id from job_leads l join companies c on c.id = l.company_id
        where l.id = $1 and l.user_id = $2`,
      [lid, uid],
    )
    if (!l) throw notFound('Lead')
    return l
  }

  r.post('/finder/leads/:id/save', async (c) => {
    const uid = c.get('user').id
    const l = await lead(uid, c.req.param('id'))
    if (l.application_id) {
      const [existing] = await db.q('select id from applications where id = $1 and archived_at is null', [l.application_id])
      if (existing) return c.json(await card(db, l.application_id))
    }
    const saved = await saveAsApplication(uid, {
      company_id: l.company_id, title: l.title, location: l.location, work_mode: l.work_mode,
      pay_min: l.pay_min, pay_max: l.pay_max, currency: l.currency ?? 'USD', job_url: l.url, source: 'finder',
    })
    await db.q(`update job_leads set status = 'saved', application_id = $2 where id = $1 returning id`, [l.id, saved.id])
    return c.json(saved)
  })

  r.post('/finder/leads/:id/unsave', async (c) => {
    // Undo a save: archives the Saved application if it never moved past Saved.
    const uid = c.get('user').id
    const l = await lead(uid, c.req.param('id'))
    if (l.application_id) {
      await db.q(`update applications set archived_at = now() where id = $1 and stage = 'saved' returning id`, [l.application_id])
    }
    await db.q(`update job_leads set status = 'new', application_id = null where id = $1 returning id`, [l.id])
    return c.json(await lead(uid, l.id))
  })

  r.post('/finder/leads/:id/dismiss', async (c) => {
    const uid = c.get('user').id
    const l = await lead(uid, c.req.param('id'))
    await db.q(`update job_leads set status = 'dismissed' where id = $1 returning id`, [l.id])
    return c.json(await lead(uid, l.id))
  })

  r.post('/finder/refresh', async (c) => {
    const uid = c.get('user').id
    const companies = await db.q<{ id: string; name: string; ats_provider: 'greenhouse' | 'lever' | 'ashby'; ats_slug: string }>(
      `select id, name, ats_provider, ats_slug from companies
        where user_id = $1 and followed and ats_provider is not null and ats_slug is not null`,
      [uid],
    )
    let added = 0
    const errors: string[] = []
    for (const co of companies) {
      let drafts
      try {
        drafts = await fetchBoard(co.ats_provider, co.ats_slug, deps.fetch, deps.settings.fetchTimeoutMs)
      } catch (e) {
        errors.push(`${co.name}: ${(e as Error).message}`) // one broken board must not stop the rest
        continue
      }
      for (const d of drafts) {
        const ins = await db.q(
          `insert into job_leads (user_id, company_id, external_id, title, location, work_mode, url, posted_at, pay_min, pay_max, currency)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           on conflict (company_id, external_id) do nothing returning id`,
          [uid, co.id, d.external_id, d.title, d.location, d.work_mode, d.url, d.posted_at, d.pay_min, d.pay_max, d.currency],
        )
        added += ins.length
      }
      await db.q('update companies set last_synced_at = now() where id = $1 returning id', [co.id])
    }
    return c.json<RefreshResult>({ companies: companies.length, new_leads: added, errors })
  })

  // ---------- companies ----------

  r.get('/companies', async (c) => {
    const uid = c.get('user').id
    const followed = c.req.query('followed')
    const extra = followed === 'true' ? ' and followed' : followed === 'false' ? ' and not followed' : ''
    return c.json(await db.q<Company>(`select ${COMPANY_COLS} from companies where user_id = $1${extra} order by name`, [uid]))
  })

  r.post('/companies', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, CompanyCreate)
    const cid = await companyByName(db, uid, b.name)
    const rest: Record<string, unknown> = { ...b }
    delete rest.name
    const set = setClause(rest, ['website', 'ats_provider', 'ats_slug', 'followed'], 2)
    const [co] = set.sql
      ? await db.q<Company>(`update companies set ${set.sql} where id = $1 returning ${COMPANY_COLS}`, [cid, ...set.values])
      : await db.q<Company>(`select ${COMPANY_COLS} from companies where id = $1`, [cid])
    return c.json(co, 201)
  })

  r.patch('/companies/:id', async (c) => {
    const uid = c.get('user').id
    const cid = c.req.param('id')
    if (!isUuid(cid)) throw notFound('Company')
    const [owned] = await db.q('select id from companies where id = $1 and user_id = $2', [cid, uid])
    if (!owned) throw notFound('Company')
    const set = setClause(await body(c, CompanyUpdate), ['name', 'website', 'ats_provider', 'ats_slug', 'followed'], 2)
    const [co] = set.sql
      ? await db.q<Company>(`update companies set ${set.sql} where id = $1 returning ${COMPANY_COLS}`, [cid, ...set.values])
      : await db.q<Company>(`select ${COMPANY_COLS} from companies where id = $1`, [cid])
    return c.json(co)
  })

  return r
}
