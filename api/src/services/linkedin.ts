/**
 * LinkedIn job links.
 *
 * LinkedIn has no public job-search API and its terms rule out scraping, so Pivot never crawls or
 * searches it. When someone pastes a job link we read that one public page, once, as ourselves:
 * no login, no browser disguise, no retries. If LinkedIn declines, the caller gets whatever the link
 * itself says and the person fills in the rest.
 */
import type { JobDraft } from '../contract'
import { FetchError, type FetchOptions, decodeEntities, fetchPage, htmlToMarkdown, isLoginPage, parseJobPosting } from './importer'

export interface LinkedInResult {
  draft: JobDraft
  /** Why the details are incomplete; null when the page was read. */
  problem: string | null
}

export function isLinkedIn(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === 'linkedin.com' || host.endsWith('.linkedin.com') || host === 'lnkd.in'
  } catch {
    return false
  }
}

/** The job id in any LinkedIn job link: /jobs/view/<id>, /jobs/view/<slug>-<id>, or ?currentJobId=<id>. */
export function linkedInJobId(url: string): string | null {
  const u = new URL(url)
  const view = u.pathname.match(/\/jobs\/view\/(?:[^/]*?-)?(\d{6,})\/?$/)
  if (view) return view[1]!
  const current = u.searchParams.get('currentJobId')
  return current && /^\d{6,}$/.test(current) ? current : null
}

export const linkedInJobUrl = (id: string) => `https://www.linkedin.com/jobs/view/${id}/`

const titleCase = (slug: string) =>
  slug.split('-').filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ')

/** "senior-designer-at-acme-robotics-123456" → Senior Designer, Acme Robotics. */
export function hintFromSlug(url: string): { title: string | null; company_name: string | null } {
  const raw = new URL(url).pathname.match(/\/jobs\/view\/([^/]+)-\d{6,}\/?$/)?.[1]
  if (!raw) return { title: null, company_name: null }
  let slug = raw
  try {
    slug = decodeURIComponent(raw)
  } catch {
    /* keep it encoded */
  }
  const at = slug.lastIndexOf('-at-')
  if (at < 1) return { title: titleCase(slug) || null, company_name: null }
  return { title: titleCase(slug.slice(0, at)), company_name: titleCase(slug.slice(at + 4)) || null }
}

/** LinkedIn page titles read "Acme hiring Senior Designer in Austin, Texas, United States | LinkedIn". */
export function parseLinkedInTitle(title: string | null) {
  const m = title?.replace(/\s*\|\s*LinkedIn\s*$/i, '').match(/^(.+?) hiring (.+)$/)
  if (!m) return null
  const at = m[2]!.lastIndexOf(' in ')
  return {
    company_name: m[1]!.trim(),
    title: (at > 0 ? m[2]!.slice(0, at) : m[2]!).trim(),
    location: at > 0 ? m[2]!.slice(at + 4).trim() : null,
  }
}

export function parseLinkedInPage(html: string, url: string): JobDraft | null {
  const base = parseJobPosting(html, url)
  const fromTitle = parseLinkedInTitle(base.title)
  // JSON-LD gives a clean title; otherwise the page title must have the "X hiring Y" form.
  if (!fromTitle && !(base.title && base.company_name && base.company_name !== 'LinkedIn')) return null
  const body = html.match(/<div[^>]*class="[^"]*show-more-less-html__markup[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1]
  const draft = { ...base, ...(fromTitle ?? {}) }
  if (fromTitle) draft.description_md = body ? htmlToMarkdown(body) : base.description_md
  if (!draft.work_mode && /\bremote\b/i.test(`${draft.title} ${draft.location ?? ''}`)) draft.work_mode = 'remote'
  return draft
}

export async function importLinkedIn(url: string, opts: FetchOptions = {}): Promise<LinkedInResult> {
  let source = url
  if (new URL(url).hostname.toLowerCase() === 'lnkd.in') {
    // LinkedIn's short links: follow the redirect, or read the target from its "leaving LinkedIn" page.
    const page = await fetchPage(url, opts)
    const target = page.html.match(/https:\/\/(?:[a-z]+\.)?linkedin\.com\/jobs\/[^"'<>\s]+/i)?.[0]
    source = isLinkedIn(page.url) && linkedInJobId(page.url) ? page.url : target ? decodeEntities(target) : page.url
  }
  const id = linkedInJobId(source)
  if (!id) throw new FetchError("That LinkedIn link isn't a job. Open the job, then Share → Copy link")

  const job_url = linkedInJobUrl(id)
  const blank: JobDraft = {
    ...hintFromSlug(source), location: null, work_mode: null, employment_type: null, pay_min: null, pay_max: null,
    currency: null, description_md: null, job_url, posted_at: null,
  }
  try {
    const page = await fetchPage(job_url, opts)
    // Expired jobs redirect to a search page, private ones to a login page: neither is this job.
    if (!isLoginPage(page.url) && linkedInJobId(page.url) === id) {
      const draft = parseLinkedInPage(page.html, job_url)
      if (draft) return { draft, problem: null }
    }
    return { draft: blank, problem: "LinkedIn didn't share this job's details. Fill in what's missing." }
  } catch (e) {
    if (!(e instanceof FetchError)) throw e
    const gone = /answered (404|410)/.test(e.message)
    return {
      draft: blank,
      problem: gone
        ? 'LinkedIn says this job is closed or no longer public. You can still add it by hand.'
        : "LinkedIn didn't share this job's details. Fill in what's missing.",
    }
  }
}
