/**
 * Read a job from text the person copied off a LinkedIn job page.
 * LinkedIn blocks servers from reading its pages, but the person already has the page open.
 * Layouts change, so anything not recognised stays null and is left for the person to fill in.
 */
import type { EmploymentType, JobDraft, WorkMode } from '@api/contract'

export type JobTextFields = Pick<
  JobDraft,
  'title' | 'company_name' | 'location' | 'work_mode' | 'employment_type' | 'pay_min' | 'pay_max' | 'description_md'
>

const AGO = /\b\d+\s+(?:minute|hour|day|week|month|year)s?\s+ago\b/i
const NOISE = /^(share|save|apply|easy apply|show more options|more options|promoted.*|actively (?:hiring|recruiting|reviewing).*|.* logo|·)$/i
const JOB_HEADING = /^about (?:the|this) job$/i
const END = /^(?:set alert for similar jobs|similar jobs|more jobs|people also viewed|seniority level|job search faster with premium|referrals increase your chances.*)$/i

function workMode(lines: string[]): WorkMode | null {
  for (const l of lines) {
    const m = l.match(/^(?:.*\()?(remote|hybrid|on-?site)\)?(?:\s*·.*)?$/i)
    if (m) return m[1]!.toLowerCase().replace('-', '') as WorkMode
  }
  return null
}

function employment(lines: string[]): EmploymentType | null {
  const kinds: [RegExp, EmploymentType][] = [
    [/^full[- ]time$/i, 'full_time'], [/^part[- ]time$/i, 'part_time'], [/^contract$/i, 'contract'], [/^internship$/i, 'internship'],
  ]
  for (const l of lines) for (const [re, kind] of kinds) if (re.test(l)) return kind
  return null
}

/** Yearly dollar ranges only: "$150K/yr - $180K/yr", "$150,000 – $180,000". Hourly rates are skipped. */
function pay(text: string): { pay_min: number | null; pay_max: number | null } {
  const amount = (n: string, k?: string) => Math.round(Number(n.replace(/,/g, '')) * (k ? 1000 : 1))
  for (const m of text.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?(?:\s?\/\s?\w+)?\s*(?:-|–|—|to)\s*\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?/gi)) {
    const low = amount(m[1]!, m[2] ?? (Number(m[1]!.replace(/,/g, '')) < 1000 ? m[4] : undefined))
    const high = amount(m[3]!, m[4])
    if (low >= 10_000 && high >= low && high < 10_000_000) return { pay_min: low, pay_max: high }
  }
  return { pay_min: null, pay_max: null }
}

function description(lines: string[], start: number): string | null {
  let end = lines.length
  for (let i = start; i < lines.length; i++) {
    // Employers write "About the company" too; LinkedIn's own section is followed by a follower count.
    const companyCard = /^about the company$/i.test(lines[i]!) && lines.slice(i + 1, i + 8).some((l) => /\bfollowers$/i.test(l))
    if (END.test(lines[i]!) || companyCard) {
      end = i
      break
    }
  }
  const text = lines.slice(start, end)
    .filter((l) => !/^(?:show|see|…\s*|\.\.\.\s*)?\s*(?:more|less)$/i.test(l))
    .map((l) => l.replace(/^[•●▪◦]\s*/, '- '))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return text || null
}

export function parseJobText(raw: string): JobTextFields {
  const lines = raw.replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n').map((l) => l.trim())
  const about = lines.findIndex((l) => JOB_HEADING.test(l))
  const head = (about >= 0 ? lines.slice(0, about) : lines.slice(0, 60)).filter(Boolean)

  let title: string | null = null
  let company_name: string | null = null
  let location: string | null = null

  // The line with the posting's age sits under the title: "Austin, TX · 2 weeks ago · Over 100 applicants".
  const at = head.findLastIndex((l) => AGO.test(l) && (l.includes('·') || l.length < 40))
  if (at > 0) {
    const above = head.slice(0, at).filter((l, i, all) => !NOISE.test(l) && l !== all[i - 1])
    if (head[at]!.includes('·')) {
      const place = head[at]!.split('·')[0]!.trim()
      location = AGO.test(place) ? null : place
      title = above.at(-1) ?? null
      company_name = above.at(-2) ?? null
    } else {
      // Signed-out page: title, company, place, then the age on its own line.
      ;[title, company_name, location] = [above.at(-3) ?? null, above.at(-2) ?? null, above.at(-1) ?? null]
    }
  }
  const tab = head.map((l) => l.match(/^(?:\(\d+\)\s*)?(.+?) hiring (.+) in (.+?) \| LinkedIn$/)).find(Boolean)
  if (tab) [company_name, title, location] = [tab[1]!, tab[2]!, tab[3]!]

  title = title?.replace(/\s*\((?:verified job|with verification)\)$/i, '').slice(0, 200) ?? null
  const found = at > 0 || !!tab
  const top = at > 0 ? head.slice(Math.max(0, at - 4)) : head
  const headPay = pay(top.join('\n'))
  const body = about >= 0 ? description(lines, about + 1) : found ? null : description(lines, 0)
  return {
    title,
    company_name: company_name?.slice(0, 200) ?? null,
    location: location?.replace(/\s*\((?:remote|hybrid|on-?site)\)$/i, '').slice(0, 200) ?? null,
    work_mode: workMode(top.filter((l) => l !== title)),
    employment_type: employment(top),
    ...(headPay.pay_min ? headPay : pay(body ?? '')),
    description_md: body,
  }
}
