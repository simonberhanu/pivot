/** Live job search inside Finder: search Himalayas, save a result. */
import { Hono } from 'hono'
import type { JobSearch } from '../contract'
import { type AppEnv, type Deps, requireUser, stageCtx } from '../deps'
import { ApiError } from '../errors'
import { card, companyByName, insertSavedRole } from '../services/common'
import { JobSearchError, fetchJob, jobPage, searchJobs } from '../services/himalayas'
import { JobSave, body, intParam } from '../validate'

export function jobRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('/jobs/*', requireUser(deps))

  const ask = async <T>(p: Promise<T>): Promise<T> => {
    try {
      return await p
    } catch (e) {
      if (e instanceof JobSearchError) throw new ApiError(422, e.message)
      throw e
    }
  }

  /** Saved roles by job page; links carry tracking parameters, so only the part before "?" counts. */
  const savedByPage = async (uid: string, pages: string[]) => {
    const rows = pages.length
      ? await db.q<{ id: string; page: string }>(
          `select id, split_part(job_url, '?', 1) as page from applications
            where user_id = $1 and archived_at is null
              and split_part(job_url, '?', 1) in (select json_array_elements_text($2::json))`,
          [uid, JSON.stringify(pages)],
        )
      : []
    return new Map(rows.map((x) => [x.page, x.id]))
  }

  r.get('/jobs/search', async (c) => {
    const q = c.req.query('q')?.trim().slice(0, 100) ?? ''
    if (q.length < 2) throw new ApiError(422, 'Type a role to search for')
    const country = c.req.query('country')
    if (country && !/^[A-Za-z]{2}$/.test(country)) throw new ApiError(422, 'Pick a country from the list')
    const found = await ask(
      searchJobs(
        {
          q,
          country,
          page: intParam(c.req.query('page'), 'page', 1, 100) ?? 1,
          minPay: intParam(c.req.query('min_pay'), 'min_pay', 0, 100_000_000),
          withinDays: intParam(c.req.query('posted_within_days'), 'posted_within_days', 1, 365),
        },
        deps.fetch,
        deps.settings.fetchTimeoutMs,
      ),
    )
    const saved = await savedByPage(c.get('user').id, found.jobs.map((j) => jobPage(j.id)))
    return c.json<JobSearch>({ ...found, jobs: found.jobs.map((j) => ({ ...j, application_id: saved.get(jobPage(j.id)) ?? null })) })
  })

  r.post('/jobs/save', async (c) => {
    const uid = c.get('user').id
    const { id } = await body(c, JobSave)
    const have = (await savedByPage(uid, [jobPage(id)])).get(jobPage(id))
    if (have) return c.json(await card(db, have))
    const job = await ask(fetchJob(id, deps.fetch, deps.settings.fetchTimeoutMs))
    const made = await insertSavedRole(await stageCtx(deps, uid), {
      ...job,
      company_id: await companyByName(db, uid, job.company_name),
      job_url: job.url,
      source: 'himalayas',
    })
    return c.json(await card(db, made), 201)
  })

  return r
}
