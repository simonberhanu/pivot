/**
 * Import a job posting from its URL.
 *
 * Most job pages (Greenhouse, Lever, Ashby, Workday, many career sites) embed a schema.org
 * `JobPosting` as JSON-LD. We read that first and fall back to OpenGraph tags.
 * Fetching is guarded against SSRF: only http(s), public addresses, few redirects, capped size.
 */
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import type { EmploymentType, JobDraft, WorkMode } from '../contract'

export class FetchError extends Error {}

const MAX_REDIRECTS = 4
const USER_AGENT = 'PivotJobImporter/0.2 (+job posting import)'

// ---------- fetching ----------

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number]
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    )
  }
  const v6 = ip.toLowerCase()
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7))
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80') || v6.startsWith('ff')
}

type Resolve = (host: string) => Promise<string[]>
const dnsResolve: Resolve = async (host) => (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address)

export async function assertPublic(url: string, resolve: Resolve = dnsResolve): Promise<void> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    throw new FetchError('That is not a valid link')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new FetchError('Only http(s) links can be imported')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [host] : await resolve(host)
  if (!addresses.length) throw new FetchError(`Could not resolve ${host}`)
  if (addresses.some(isPrivateAddress)) throw new FetchError('That link points to a private address')
}

export interface FetchOptions {
  fetchImpl?: typeof fetch
  timeoutMs?: number
  maxBytes?: number
  /** DNS lookup (tests swap it). */
  resolve?: Resolve
}

/** A page we were bounced to for signing in, rather than the one asked for. */
export const isLoginPage = (url: string) =>
  /\/(login|log-in|signin|sign-in|authwall|checkpoint)(\/|$)/i.test(new URL(url).pathname)

export async function fetchPage(
  url: string,
  opts: FetchOptions = {},
): Promise<{ url: string; html: string }> {
  const { fetchImpl = fetch, timeoutMs = 10_000, maxBytes = 2_000_000 } = opts
  let current = url
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(current, opts.resolve)
    let res: Response
    try {
      res = await fetchImpl(current, {
        redirect: 'manual',
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (e) {
      throw new FetchError(`Could not fetch the page (${(e as Error).name})`)
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      if (!location) throw new FetchError('Redirect without a location')
      current = new URL(location, current).toString()
      continue
    }
    if (res.status >= 400) throw new FetchError(`The page answered ${res.status}`)
    const reader = res.body?.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    while (reader) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        throw new FetchError('The page is too large to import')
      }
      chunks.push(value)
    }
    return { url: current, html: new TextDecoder().decode(Buffer.concat(chunks)) }
  }
  throw new FetchError('Too many redirects')
}

// ---------- parsing ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Good-enough HTML → Markdown for job descriptions (headings, bullets, paragraphs). */
export function htmlToMarkdown(fragment: string): string {
  let t = decodeEntities(fragment)
  t = t.replace(/<h[1-6][^>]*>/gi, '\n## ')
  t = t.replace(/<li[^>]*>/gi, '\n- ')
  t = t.replace(/<\/(p|div|h[1-6]|ul|ol)>|<br\s*\/?>/gi, '\n')
  t = t.replace(/<[^>]+>/g, '')
  const out: string[] = []
  for (const raw of t.split('\n')) {
    const line = raw.split(/\s+/).filter(Boolean).join(' ')
    if (!line) {
      if (out.length && out[out.length - 1] !== '') out.push('')
      continue
    }
    out.push(line)
  }
  return out.join('\n').trim()
}

type Json = Record<string, unknown>

function* nodes(data: unknown): Generator<Json> {
  if (Array.isArray(data)) for (const x of data) yield* nodes(x)
  else if (data && typeof data === 'object') {
    const o = data as Json
    yield o
    for (const k of ['@graph', 'mainEntity', 'itemListElement']) if (k in o) yield* nodes(o[k])
  }
}

const isJob = (n: Json) => {
  const t = n['@type']
  return (Array.isArray(t) ? t : [t]).includes('JobPosting')
}

const num = (v: unknown): number | null => {
  const n = Number(String(v ?? '').replace(/,/g, ''))
  return v == null || v === '' || !Number.isFinite(n) ? null : Math.trunc(n)
}

function salary(n: Json): [number | null, number | null, string | null] {
  let base = (n.baseSalary ?? n.estimatedSalary) as unknown
  if (Array.isArray(base)) base = base[0]
  if (!base || typeof base !== 'object') return [null, null, null]
  const b = base as Json
  const currency = typeof b.currency === 'string' ? b.currency : null
  const value = (b.value ?? b) as unknown
  let lo: number | null
  let hi: number | null
  let unit = ''
  if (value && typeof value === 'object') {
    const v = value as Json
    unit = String(v.unitText ?? '').toUpperCase()
    lo = num(v.minValue ?? v.value)
    hi = num(v.maxValue ?? v.value)
  } else {
    lo = hi = num(value)
  }
  const factor = ({ HOUR: 2080, MONTH: 12, WEEK: 52 } as Record<string, number>)[unit] ?? 1
  return [lo == null ? null : lo * factor, hi == null ? null : hi * factor, currency]
}

function location(n: Json): string | null {
  let loc = n.jobLocation as unknown
  if (Array.isArray(loc)) loc = loc[0]
  if (loc && typeof loc === 'object') {
    const addr = ((loc as Json).address ?? loc) as unknown
    if (addr && typeof addr === 'object') {
      const a = addr as Json
      const text = [a.addressLocality, a.addressRegion].filter((p) => typeof p === 'string' && p).join(', ')
      return text || (typeof a.addressCountry === 'string' ? a.addressCountry : null)
    }
    if (typeof addr === 'string') return addr
  }
  return null
}

const EMPLOYMENT: Record<string, EmploymentType> = {
  FULL_TIME: 'full_time',
  PART_TIME: 'part_time',
  CONTRACTOR: 'contract',
  TEMPORARY: 'contract',
  INTERN: 'internship',
}

function instant(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const d = new Date(/T/.test(v) ? v : `${v}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

const attrs = (tag: string) => {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) out[m[1]!.toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? ''
  return out
}

export function parseJobPosting(html: string, url: string): JobDraft {
  const empty: JobDraft = {
    title: null, company_name: null, location: null, work_mode: null, employment_type: null,
    pay_min: null, pay_max: null, currency: null, description_md: null, job_url: url, posted_at: null,
  }
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if ((attrs(m[1]!).type ?? '').toLowerCase() !== 'application/ld+json') continue
    let data: unknown
    try {
      data = JSON.parse(m[2]!)
    } catch {
      continue
    }
    for (const n of nodes(data)) {
      if (!isJob(n)) continue
      const [lo, hi, cur] = salary(n)
      let et = n.employmentType as unknown
      if (Array.isArray(et)) et = et[0]
      const remote = String(n.jobLocationType ?? '').toUpperCase() === 'TELECOMMUTE'
      const org = n.hiringOrganization as unknown
      const company = org && typeof org === 'object' ? ((org as Json).name as string) : typeof org === 'string' ? org : null
      const title = typeof n.title === 'string' ? n.title.trim() : ''
      return {
        ...empty,
        title: title || null,
        company_name: company ?? null,
        location: location(n) ?? (remote ? 'Remote' : null),
        work_mode: remote ? ('remote' as WorkMode) : null,
        employment_type: et ? (EMPLOYMENT[String(et).toUpperCase()] ?? null) : null,
        pay_min: lo,
        pay_max: hi,
        currency: cur,
        description_md: typeof n.description === 'string' ? htmlToMarkdown(n.description) : null,
        posted_at: instant(n.datePosted),
      }
    }
  }
  // Fallback: OpenGraph / <title>.
  const meta: Record<string, string> = {}
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0])
    const key = (a.property || a.name || '').toLowerCase()
    if (key && 'content' in a && !(key in meta)) meta[key] = decodeEntities(a.content!)
  }
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const title = meta['og:title'] || (titleTag ? decodeEntities(titleTag).trim() : '') || null
  return {
    ...empty,
    title: title ? title.split(/\s+/).join(' ') : null,
    company_name: meta['og:site_name'] ?? null,
    description_md: meta['og:description'] ?? meta.description ?? null,
  }
}

export async function importFromUrl(url: string, opts: FetchOptions = {}): Promise<JobDraft> {
  const page = await fetchPage(url, opts)
  if (isLoginPage(page.url) && !isLoginPage(url)) throw new FetchError('That page needs a sign-in, so Pivot can\'t read it; add the role by hand')
  const draft = parseJobPosting(page.html, page.url)
  if (!draft.company_name) {
    const host = new URL(page.url).hostname.replace(/^www\./, '').split('.')[0] ?? ''
    draft.company_name = host ? host[0]!.toUpperCase() + host.slice(1) : null
  }
  return draft
}
