/**
 * Public job-board APIs for companies the user follows.
 * Greenhouse: https://boards-api.greenhouse.io/v1/boards/{slug}/jobs
 * Lever:      https://api.lever.co/v0/postings/{slug}?mode=json
 * Ashby:      https://api.ashbyhq.com/posting-api/job-board/{slug}
 * The parse* functions are pure so they can be tested without the network.
 */
import type { WorkMode } from '../contract'

export interface LeadDraft {
  external_id: string
  title: string
  location: string | null
  work_mode: WorkMode | null
  url: string | null
  posted_at: string | null
  pay_min: number | null
  pay_max: number | null
  currency: string | null
}

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const iso = (v: unknown) => {
  if (typeof v !== 'string') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function workMode(location: string | null | undefined, hint?: string | null): WorkMode | null {
  const t = `${hint ?? ''} ${location ?? ''}`.toLowerCase()
  if (t.includes('remote')) return 'remote'
  if (t.includes('hybrid')) return 'hybrid'
  if (t.includes('onsite') || t.includes('on-site') || t.includes('in office')) return 'onsite'
  return null
}

const lead = (d: Partial<LeadDraft> & Pick<LeadDraft, 'external_id' | 'title'>): LeadDraft => ({
  location: null, work_mode: null, url: null, posted_at: null, pay_min: null, pay_max: null, currency: null, ...d,
})

export function parseGreenhouse(data: Json): LeadDraft[] {
  return (data.jobs ?? []).map((j: Json) => {
    const loc = j.location?.name ?? null
    return lead({
      external_id: String(j.id), title: String(j.title ?? '').trim(), location: loc, work_mode: workMode(loc),
      url: j.absolute_url ?? null, posted_at: iso(j.first_published ?? j.updated_at),
    })
  })
}

export function parseLever(data: Json[]): LeadDraft[] {
  return data.map((j) => {
    const loc = j.categories?.location ?? null
    const s = j.salaryRange ?? {}
    return lead({
      external_id: String(j.id), title: String(j.text ?? '').trim(), location: loc, work_mode: workMode(loc, j.workplaceType),
      url: j.hostedUrl ?? null, posted_at: typeof j.createdAt === 'number' ? new Date(j.createdAt).toISOString() : null,
      pay_min: s.min ?? null, pay_max: s.max ?? null, currency: s.currency ?? null,
    })
  })
}

export function parseAshby(data: Json): LeadDraft[] {
  return (data.jobs ?? [])
    .filter((j: Json) => j.isListed !== false)
    .map((j: Json) =>
      lead({
        external_id: String(j.id ?? j.jobUrl), title: String(j.title ?? '').trim(), location: j.location ?? null,
        work_mode: workMode(j.location, j.isRemote ? 'remote' : j.workplaceType), url: j.jobUrl ?? null,
        posted_at: iso(j.publishedAt),
      }),
    )
}

const ENDPOINTS = {
  greenhouse: ['https://boards-api.greenhouse.io/v1/boards/{slug}/jobs', parseGreenhouse],
  lever: ['https://api.lever.co/v0/postings/{slug}?mode=json', parseLever],
  ashby: ['https://api.ashbyhq.com/posting-api/job-board/{slug}', parseAshby],
} as const

export async function fetchBoard(provider: keyof typeof ENDPOINTS, slug: string, fetchImpl: typeof fetch = fetch, timeoutMs = 10_000) {
  const [tpl, parse] = ENDPOINTS[provider]
  const res = await fetchImpl(tpl.replace('{slug}', encodeURIComponent(slug)), { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (parse as (d: unknown) => LeadDraft[])(await res.json()).filter((l) => l.title)
}
