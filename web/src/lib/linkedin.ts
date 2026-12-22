import type { WorkMode } from '@api/contract'

/** First http(s) link in pasted or shared text ("Check out this job at Acme: https://…"). */
export function firstLink(text: string): string | null {
  return text.match(/https?:\/\/[^\s<>"']+/)?.[0]?.replace(/[).,;]+$/, '') ?? null
}

const WORKPLACE: Record<WorkMode, string> = { onsite: '1', remote: '2', hybrid: '3' }

/** LinkedIn's own job search, with Finder's search text and filters carried over. */
export function linkedInSearchUrl(f: { q: string; workMode: WorkMode | null; postedWithinDays: number | null }): string {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set('keywords', f.q.trim())
  if (f.workMode) p.set('f_WT', WORKPLACE[f.workMode])
  if (f.postedWithinDays) p.set('f_TPR', `r${f.postedWithinDays * 86_400}`)
  const s = p.toString()
  return `https://www.linkedin.com/jobs/search/${s ? `?${s}` : ''}`
}
