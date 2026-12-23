/**
 * Remote job search through Himalayas' public API (no key needed).
 * Its terms: credit Himalayas with a visible link, apply through its links, don't pass the jobs on.
 */
import type { EmploymentType, JobResult } from '../contract'
import { decodeEntities, htmlToMarkdown } from './importer'

const BASE = 'https://himalayas.app/jobs/api'
const HEADERS = { accept: 'application/json', 'user-agent': 'Pivot/0.2 (job tracker)' }
const PAGE_SIZE = 20
/** Pay and date are filtered here, so one request may read a few pages to find enough matches. */
const ENOUGH = 10
const MAX_PAGES = 3

/** Messages are written for the person. */
export class JobSearchError extends Error {}

export interface JobQuery {
  q: string
  /** Two-letter code; leave out for jobs open anywhere. */
  country?: string
  /** Yearly, in US dollars. */
  minPay?: number | null
  withinDays?: number | null
  page?: number
}

interface RawJob {
  title?: string
  excerpt?: string
  companyName?: string
  employmentType?: string
  minSalary?: number | null
  maxSalary?: number | null
  salaryPeriod?: string
  currency?: string | null
  locationRestrictions?: string[]
  description?: string
  pubDate?: number
  applicationLink?: string
  guid?: string
}

const EMPLOYMENT: Record<string, EmploymentType> = {
  'Full Time': 'full_time', 'Part Time': 'part_time', Contractor: 'contract', Temporary: 'contract', Intern: 'internship',
}
const PERIODS: Record<string, { perYear: number; label: string }> = {
  hourly: { perYear: 2080, label: 'an hour' },
  weekly: { perYear: 52, label: 'a week' },
  fortnightly: { perYear: 26, label: 'every two weeks' },
  monthly: { perYear: 12, label: 'a month' },
}

const clean = (s: string | undefined) => decodeEntities((s ?? '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
const positive = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? n : null)

/** "company/job-slug", the part of a job's address that identifies it. */
export function jobId(url: string | undefined): string | null {
  const m = url?.match(/^https:\/\/himalayas\.app\/companies\/([^/?#\s]+)\/jobs\/([^/?#\s]+)/)
  return m ? `${m[1]}/${m[2]}` : null
}
export const jobPage = (id: string) => `https://himalayas.app/companies/${id.replace('/', '/jobs/')}`

function countryName(code: string | undefined) {
  try {
    return code ? new Intl.DisplayNames('en', { type: 'region' }).of(code.toUpperCase()) : undefined
  } catch {
    return undefined
  }
}

function openTo(places: string[] | undefined, country?: string) {
  if (!places?.length) return 'Remote, worldwide'
  const mine = countryName(country)
  const [first, ...rest] = mine && places.includes(mine) ? [mine, ...places.filter((p) => p !== mine)] : places
  return `Remote, ${first}${rest.length === 1 ? ` or ${rest[0]}` : rest.length ? ` + ${rest.length} more countries` : ''}`.slice(0, 200)
}

function payText(low: number | null, high: number | null, currency: string, label: string) {
  const f = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger' } as Intl.NumberFormatOptions)
  const parts = [low, high].filter((n) => n !== null)
  return parts.length ? `${[...new Set(parts)].map((n) => f.format(n)).join('–')} ${label}` : null
}

export function toJob(j: RawJob, country?: string): Omit<JobResult, 'application_id'> | null {
  const id = jobId(j.guid)
  const title = clean(j.title).slice(0, 200)
  if (!id || !title || jobId(j.applicationLink) === null) return null
  const low = positive(j.minSalary)
  const max = positive(j.maxSalary)
  const high = low && max && max < low ? null : max
  const period = PERIODS[j.salaryPeriod ?? '']
  const currency = /^[A-Z]{3}$/.test(j.currency ?? '') ? j.currency! : 'USD'
  return {
    id,
    title,
    company_name: clean(j.companyName).slice(0, 200) || 'Company not listed',
    location: openTo(j.locationRestrictions, country),
    work_mode: 'remote',
    employment_type: EMPLOYMENT[j.employmentType ?? ''] ?? null,
    pay_min: period || low === null ? null : Math.round(low),
    pay_max: period || high === null ? null : Math.round(high),
    pay_text: period ? payText(low, high, currency, period.label) : null,
    currency,
    url: j.applicationLink!,
    posted_at: j.pubDate ? new Date(j.pubDate * 1000).toISOString() : null,
  }
}

function paysEnough(j: RawJob, minPay: number) {
  const top = Math.max(positive(j.minSalary) ?? 0, positive(j.maxSalary) ?? 0)
  return j.currency === 'USD' && top * (PERIODS[j.salaryPeriod ?? '']?.perYear ?? 1) >= minPay
}

async function get(path: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<Response> {
  let res: Response
  try {
    res = await fetchImpl(BASE + path, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new JobSearchError("Couldn't reach Himalayas. Try again in a moment")
  }
  if (res.status === 429) throw new JobSearchError('Himalayas is busy right now. Try again in a minute')
  return res
}

async function read<T>(res: Response): Promise<T> {
  const data = res.ok ? await res.json().catch(() => null) : null
  if (!data) throw new JobSearchError(`Himalayas couldn't answer that request${res.ok ? '' : ` (${res.status})`}`)
  return data as T
}

export async function searchJobs(query: JobQuery, fetchImpl: typeof fetch, timeoutMs = 10_000) {
  const since = query.withinDays ? Date.now() / 1000 - query.withinDays * 86_400 : null
  const filtering = !!since || !!query.minPay
  const found = new Map<string, Omit<JobResult, 'application_id'>>()
  let page = query.page ?? 1
  let total = 0
  let more = true
  for (let pages = 0; more && pages < (filtering ? MAX_PAGES : 1) && found.size < ENOUGH; pages++, page++) {
    const p = new URLSearchParams({ q: query.q, page: String(page) })
    if (query.country) p.set('country', query.country)
    if (since) p.set('sort', 'recent') // newest first, so reading can stop at the first old job
    const data = await read<{ totalCount?: number; jobs?: RawJob[] }>(await get(`/search?${p}`, fetchImpl, timeoutMs))
    const raw = data.jobs ?? []
    total = data.totalCount ?? raw.length
    for (const j of raw) {
      if (since && (j.pubDate ?? 0) < since) continue
      if (query.minPay && !paysEnough(j, query.minPay)) continue
      const job = toJob(j, query.country)
      if (job) found.set(job.id, job)
    }
    more = raw.length > 0 && page * PAGE_SIZE < total && !(since && raw.some((j) => (j.pubDate ?? 0) < since))
  }
  return { total: filtering ? null : total, next_page: more ? page : null, jobs: [...found.values()] }
}

/** One job in full, straight from Himalayas, so what gets saved never depends on the browser. */
export async function fetchJob(id: string, fetchImpl: typeof fetch, timeoutMs = 10_000) {
  const [company, slug] = id.split('/') as [string, string]
  const res = await get(`/companies/${encodeURIComponent(company)}/jobs/${encodeURIComponent(slug)}`, fetchImpl, timeoutMs)
  if (res.status === 404 || res.status === 410) throw new JobSearchError('That job has closed')
  const { job: raw } = await read<{ job?: RawJob }>(res)
  const job = raw && toJob(raw)
  if (!job) throw new JobSearchError('Himalayas sent a job Pivot could not read')
  const text = htmlToMarkdown(raw.description ?? '').slice(0, 50_000)
  return { ...job, description_md: [job.pay_text && `Pay: ${job.pay_text}`, text].filter(Boolean).join('\n\n') || null }
}
