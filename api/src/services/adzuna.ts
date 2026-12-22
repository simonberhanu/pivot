/** Job search through Adzuna's official API, with the person's own free key. */
import type { EmploymentType, JobResult, WorkMode } from '../contract'
import { decodeEntities } from './importer'

/** Countries Adzuna covers, with the currency its pay figures use. */
export const COUNTRIES = {
  us: 'USD', gb: 'GBP', ca: 'CAD', au: 'AUD', nz: 'NZD', at: 'EUR', be: 'EUR', br: 'BRL', ch: 'CHF', de: 'EUR',
  es: 'EUR', fr: 'EUR', in: 'INR', it: 'EUR', mx: 'MXN', nl: 'EUR', pl: 'PLN', sg: 'SGD', za: 'ZAR',
} as const
export type Country = keyof typeof COUNTRIES
export const PAGE_SIZE = 20

export interface Account {
  app_id: string
  app_key: string
  country: Country
}

export interface JobQuery {
  q: string
  where?: string
  workMode?: WorkMode | null
  minPay?: number | null
  withinDays?: number | null
  page?: number
}

/** Messages are written for the person; they never contain the request URL, which holds the key. */
export class AdzunaError extends Error {}

interface RawJob {
  id?: string | number
  title?: string
  description?: string
  created?: string
  redirect_url?: string
  company?: { display_name?: string }
  location?: { display_name?: string }
  salary_min?: number
  salary_max?: number
  salary_is_predicted?: string | number
  contract_time?: string
  contract_type?: string
}

const clean = (s: string | undefined) => decodeEntities((s ?? '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
const pay = (n: number | undefined) => (typeof n === 'number' && n > 0 ? Math.round(n) : null)

function employment(j: RawJob): EmploymentType | null {
  if (j.contract_type === 'contract') return 'contract'
  if (j.contract_time === 'part_time') return 'part_time'
  return j.contract_time === 'full_time' ? 'full_time' : null
}

export function toJob(j: RawJob, country: Country): Omit<JobResult, 'application_id'> | null {
  const title = clean(j.title).slice(0, 200)
  if (!j.id || !title || !/^https?:\/\//.test(j.redirect_url ?? '')) return null
  const location = clean(j.location?.display_name).slice(0, 200) || null
  const words = `${title} ${location ?? ''}`
  const low = pay(j.salary_min)
  const high = pay(j.salary_max)
  return {
    id: String(j.id),
    title,
    company_name: clean(j.company?.display_name).slice(0, 200) || 'Company not listed',
    location,
    work_mode: /\bhybrid\b/i.test(words) ? 'hybrid' : /\bremote\b/i.test(words) ? 'remote' : null,
    employment_type: employment(j),
    pay_min: low,
    pay_max: low && high && high < low ? null : high,
    pay_estimated: (low ?? high) !== null && String(j.salary_is_predicted ?? '0') === '1',
    currency: COUNTRIES[country],
    url: j.redirect_url!,
    posted_at: j.created ?? null,
    snippet: clean(j.description) || null,
  }
}

export async function searchJobs(account: Account, query: JobQuery, fetchImpl: typeof fetch, timeoutMs = 10_000) {
  // Adzuna has no work-mode filter, so the word joins the search.
  const word = query.workMode === 'remote' || query.workMode === 'hybrid' ? ` ${query.workMode}` : ''
  const p = new URLSearchParams({
    app_id: account.app_id,
    app_key: account.app_key,
    results_per_page: String(PAGE_SIZE),
    what: query.q + word,
  })
  if (query.where) p.set('where', query.where)
  if (query.minPay) p.set('salary_min', String(query.minPay))
  if (query.withinDays) p.set('max_days_old', String(query.withinDays))

  let res: Response
  try {
    res = await fetchImpl(`https://api.adzuna.com/v1/api/jobs/${account.country}/search/${query.page ?? 1}?${p}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new AdzunaError("Couldn't reach Adzuna. Try again in a moment")
  }
  if (res.status === 401 || res.status === 403) throw new AdzunaError("Adzuna didn't accept that app ID and key. Check them and try again")
  if (res.status === 429) throw new AdzunaError("You've reached Adzuna's search limit for now. Try again later")
  if (!res.ok) throw new AdzunaError(`Adzuna couldn't run that search (${res.status})`)
  const data = (await res.json().catch(() => null)) as { count?: number; results?: RawJob[] } | null
  if (!data || !Array.isArray(data.results)) throw new AdzunaError('Adzuna sent an answer Pivot could not read')
  const jobs = data.results.map((j) => toJob(j, account.country)).filter((j) => j !== null)
  return { total: data.count ?? jobs.length, received: data.results.length, jobs }
}
