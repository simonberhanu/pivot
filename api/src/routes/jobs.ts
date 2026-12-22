/** Job search inside Finder: connect an Adzuna key, search, save a result. */
import { Hono } from 'hono'
import type { JobConnection, JobSearch } from '../contract'
import { type AppEnv, type Deps, requireUser, stageCtx } from '../deps'
import { ApiError } from '../errors'
import { type Account, AdzunaError, PAGE_SIZE, searchJobs } from '../services/adzuna'
import { card, companyByName, insertSavedRole } from '../services/common'
import { JobConnect, JobSave, WORK_MODES, body, intParam, oneOf } from '../validate'

/** Links carry tracking parameters that change per search; the part before "?" identifies the job. */
const linkKey = (url: string) => url.split('?')[0]!

export function jobRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('/jobs/*', requireUser(deps))

  const account = async (uid: string) =>
    (await db.q<Account>('select app_id, app_key, country from job_search_accounts where user_id = $1', [uid]))[0]

  const search = async (...args: [Account, Parameters<typeof searchJobs>[1]]) => {
    try {
      return await searchJobs(...args, deps.fetch, deps.settings.fetchTimeoutMs)
    } catch (e) {
      if (e instanceof AdzunaError) throw new ApiError(422, e.message)
      throw e
    }
  }

  const savedByLink = async (uid: string, keys: string[]) => {
    const rows = keys.length
      ? await db.q<{ id: string; key: string }>(
          `select id, split_part(job_url, '?', 1) as key from applications
            where user_id = $1 and archived_at is null
              and split_part(job_url, '?', 1) in (select json_array_elements_text($2::json))`,
          [uid, JSON.stringify(keys)],
        )
      : []
    return new Map(rows.map((x) => [x.key, x.id]))
  }

  r.get('/jobs/connection', async (c) => {
    const a = await account(c.get('user').id)
    return c.json<JobConnection>({ connected: !!a, country: a?.country ?? 'us' })
  })

  r.put('/jobs/connection', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, JobConnect)
    const now = await account(uid)
    const next = { app_id: b.app_id ?? now?.app_id, app_key: b.app_key ?? now?.app_key, country: b.country }
    if (!next.app_id || !next.app_key) throw new ApiError(422, 'Enter both the app ID and the key')
    const ready = next as Account
    await search(ready, { q: 'manager' }) // prove the key works before keeping it
    await db.q(
      `insert into job_search_accounts (user_id, app_id, app_key, country) values ($1, $2, $3, $4)
       on conflict (user_id) do update set app_id = $2, app_key = $3, country = $4, updated_at = now() returning user_id`,
      [uid, ready.app_id, ready.app_key, ready.country],
    )
    return c.json<JobConnection>({ connected: true, country: ready.country })
  })

  r.delete('/jobs/connection', async (c) => {
    await db.q('delete from job_search_accounts where user_id = $1 returning user_id', [c.get('user').id])
    return c.body(null, 204)
  })

  r.get('/jobs/search', async (c) => {
    const uid = c.get('user').id
    const a = await account(uid)
    if (!a) throw new ApiError(422, 'Connect Adzuna first')
    const q = c.req.query('q')?.trim().slice(0, 100) ?? ''
    if (q.length < 2) throw new ApiError(422, 'Type a role to search for')
    const page = intParam(c.req.query('page'), 'page', 1, 50) ?? 1
    const found = await search(a, {
      q,
      page,
      where: c.req.query('where')?.trim().slice(0, 100),
      workMode: oneOf(c.req.query('work_mode'), WORK_MODES, 'work_mode'),
      minPay: intParam(c.req.query('min_pay'), 'min_pay', 0, 100_000_000),
      withinDays: intParam(c.req.query('posted_within_days'), 'posted_within_days', 1, 365),
    })
    const saved = await savedByLink(uid, found.jobs.map((j) => linkKey(j.url)))
    return c.json<JobSearch>({
      total: found.total,
      next_page: found.received === PAGE_SIZE && page < 50 && page * PAGE_SIZE < found.total ? page + 1 : null,
      jobs: found.jobs.map((j) => ({ ...j, application_id: saved.get(linkKey(j.url)) ?? null })),
    })
  })

  r.post('/jobs/save', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, JobSave)
    const key = linkKey(b.url)
    const have = (await savedByLink(uid, [key])).get(key)
    if (have) return c.json(await card(db, have))
    const id = await insertSavedRole(await stageCtx(deps, uid), {
      ...b,
      company_id: await companyByName(db, uid, b.company_name),
      job_url: b.url,
      source: 'adzuna',
      description_md: b.snippet ? `${b.snippet}\n\nShort extract from Adzuna. Open the job link for the full description.` : null,
    })
    return c.json(await card(db, id), 201)
  })

  return r
}
