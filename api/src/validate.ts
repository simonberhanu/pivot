/** Request bodies and query strings, validated with Valibot. Unknown keys are dropped. */
import type { Context } from 'hono'
import * as v from 'valibot'
import { ApiError } from './errors'
import { COUNTRIES, type Country } from './services/adzuna'

export const STAGES = ['saved', 'applied', 'interview', 'offer', 'closed'] as const
export const CLOSE_REASONS = ['rejected', 'withdrawn', 'declined', 'accepted', 'ghosted'] as const
export const WORK_MODES = ['remote', 'hybrid', 'onsite'] as const
export const EMPLOYMENT = ['full_time', 'part_time', 'contract', 'internship'] as const
export const INTERVIEW_KINDS = ['phone', 'video', 'onsite', 'take_home', 'panel'] as const
export const INTERVIEW_STATUS = ['scheduled', 'completed', 'cancelled'] as const
export const OFFER_STATUS = ['pending', 'negotiating', 'accepted', 'declined'] as const
export const TASK_KINDS = ['prep', 'follow_up', 'deadline', 'other'] as const
export const RELATIONS = ['recruiter', 'hiring_manager', 'referrer', 'interviewer', 'other'] as const
export const ATS = ['greenhouse', 'lever', 'ashby'] as const
export const THEMES = ['dark', 'light', 'neon-cobalt', 'neon-synth', 'neon-signal', 'neon-acid'] as const

const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1, 'Must not be empty'), v.maxLength(max))
const maybe = <T extends v.GenericSchema>(s: T) => v.optional(v.nullable(s))
const date = v.pipe(v.string(), v.isoDate('Use a YYYY-MM-DD date'))
const time = v.pipe(v.string(), v.regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Use an HH:MM time'))
const instant = v.pipe(v.string(), v.isoTimestamp('Use an ISO timestamp'))
const money = v.pipe(v.number(), v.integer(), v.minValue(0))
const slug = v.pipe(v.string(), v.regex(/^[A-Za-z0-9._-]+$/, 'Board name may only use letters, digits, . _ -'), v.maxLength(120))

const payOrder = <T extends { pay_min?: number | null; pay_max?: number | null }>(o: T) =>
  o.pay_min == null || o.pay_max == null || o.pay_min <= o.pay_max

export const ApplicationCreate = v.pipe(
  v.object({
    title: text(200),
    company_name: text(200),
    stage: v.optional(v.picklist(['saved', 'applied', 'interview', 'offer'], 'Create the role first, then close it'), 'saved'),
    location: maybe(v.string()),
    work_mode: maybe(v.picklist(WORK_MODES)),
    employment_type: maybe(v.picklist(EMPLOYMENT)),
    pay_min: maybe(money),
    pay_max: maybe(money),
    currency: v.optional(v.pipe(v.string(), v.length(3)), 'USD'),
    job_url: maybe(v.string()),
    source: maybe(v.string()),
    description_md: maybe(v.string()),
    applied_on: maybe(date),
    follow_up_on: maybe(date),
  }),
  v.check(payOrder, 'pay_min must not exceed pay_max'),
)

export const ApplicationUpdate = v.object({
  title: v.optional(text(200)),
  company_name: v.optional(text(200)),
  location: maybe(v.string()),
  work_mode: maybe(v.picklist(WORK_MODES)),
  employment_type: maybe(v.picklist(EMPLOYMENT)),
  pay_min: maybe(money),
  pay_max: maybe(money),
  currency: v.optional(v.pipe(v.string(), v.length(3))),
  job_url: maybe(v.string()),
  source: maybe(v.string()),
  description_md: maybe(v.string()),
  applied_on: maybe(date),
  follow_up_on: maybe(date),
  sort_order: v.optional(v.number()),
})

export const StageChange = v.pipe(
  v.object({
    to: v.picklist(STAGES),
    close_reason: maybe(v.picklist(CLOSE_REASONS)),
    note: maybe(v.pipe(v.string(), v.maxLength(2000))),
  }),
  v.check((o) => o.to !== 'closed' || !!o.close_reason, 'close_reason is required when closing an application'),
  v.check((o) => o.to === 'closed' || !o.close_reason, 'close_reason only applies when closing'),
)

export const NoteCreate = v.object({ body_md: text(20_000), pinned: v.optional(v.boolean(), false) })
export const NoteUpdate = v.object({ body_md: v.optional(text(20_000)), pinned: v.optional(v.boolean()) })

export const InterviewCreate = v.object({
  round: maybe(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(20))),
  title: text(200),
  kind: v.optional(v.picklist(INTERVIEW_KINDS), 'video'),
  starts_at: maybe(instant),
  duration_min: maybe(v.pipe(v.number(), v.integer(), v.minValue(5), v.maxValue(600))),
  location: maybe(v.string()),
  notes: maybe(v.string()),
})

export const InterviewUpdate = v.object({
  round: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(20))),
  title: v.optional(text(200)),
  kind: v.optional(v.picklist(INTERVIEW_KINDS)),
  starts_at: maybe(instant),
  duration_min: maybe(v.pipe(v.number(), v.integer(), v.minValue(5), v.maxValue(600))),
  location: maybe(v.string()),
  status: v.optional(v.picklist(INTERVIEW_STATUS)),
  notes: maybe(v.string()),
})

export const OfferUpsert = v.object({
  base_salary: maybe(money),
  currency: v.optional(v.pipe(v.string(), v.length(3)), 'USD'),
  bonus: maybe(v.string()),
  equity: maybe(v.string()),
  start_date: maybe(date),
  respond_by: maybe(date),
  status: v.optional(v.picklist(OFFER_STATUS), 'pending'),
  notes: maybe(v.string()),
})

export const ContactCreate = v.object({
  name: text(200),
  title: maybe(v.string()),
  email: maybe(v.string()),
  phone: maybe(v.string()),
  linkedin_url: maybe(v.string()),
  notes: maybe(v.string()),
  last_contacted_on: maybe(date),
  company_id: maybe(v.pipe(v.string(), v.uuid())),
})

export const ContactUpdate = v.object({
  name: v.optional(text(200)),
  title: maybe(v.string()),
  email: maybe(v.string()),
  phone: maybe(v.string()),
  linkedin_url: maybe(v.string()),
  notes: maybe(v.string()),
  last_contacted_on: maybe(date),
})

export const ContactLink = v.pipe(
  v.object({
    relation: v.optional(v.picklist(RELATIONS), 'other'),
    contact_id: maybe(v.pipe(v.string(), v.uuid())),
    contact: maybe(ContactCreate),
  }),
  v.check((o) => !o.contact_id !== !o.contact, 'Give exactly one of contact_id or contact'),
)

export const TaskCreate = v.object({
  title: text(300),
  kind: v.optional(v.picklist(TASK_KINDS), 'other'),
  due_on: maybe(date),
  due_time: maybe(time),
  remind_at: maybe(instant),
  application_id: maybe(v.pipe(v.string(), v.uuid())),
  interview_id: maybe(v.pipe(v.string(), v.uuid())),
})

export const TaskUpdate = v.object({
  title: v.optional(text(300)),
  kind: v.optional(v.picklist(TASK_KINDS)),
  due_on: maybe(date),
  due_time: maybe(time),
  remind_at: maybe(instant),
  done: v.optional(v.boolean()),
})

export const ProfileUpdate = v.object({
  display_name: maybe(v.pipe(v.string(), v.maxLength(120))),
  headline: maybe(v.pipe(v.string(), v.maxLength(200))),
  timezone: v.optional(v.string()),
  theme: v.optional(v.picklist(THEMES)),
  follow_up_days: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(60))),
})

export const CompanyCreate = v.object({
  name: text(200),
  website: maybe(v.string()),
  ats_provider: maybe(v.picklist(ATS)),
  ats_slug: maybe(slug),
  followed: v.optional(v.boolean(), false),
})

export const CompanyUpdate = v.object({
  name: v.optional(text(200)),
  website: maybe(v.string()),
  ats_provider: maybe(v.picklist(ATS)),
  ats_slug: maybe(slug),
  followed: v.optional(v.boolean()),
})

export const ImportRequest = v.object({
  url: v.pipe(v.string(), v.url('Enter a full link starting with https://')),
  save: v.optional(v.boolean(), true),
})

const credential = v.pipe(v.string(), v.trim(), v.regex(/^[A-Za-z0-9]{4,100}$/, 'Only letters and digits, as shown on your Adzuna dashboard'))
export const JobConnect = v.object({
  app_id: v.optional(credential),
  app_key: v.optional(credential),
  country: v.picklist(Object.keys(COUNTRIES) as [Country, ...Country[]], 'Pick a country from the list'),
})

export const JobSave = v.pipe(
  v.object({
    title: text(200),
    company_name: text(200),
    location: maybe(v.pipe(v.string(), v.maxLength(200))),
    work_mode: maybe(v.picklist(WORK_MODES)),
    employment_type: maybe(v.picklist(EMPLOYMENT)),
    pay_min: maybe(money),
    pay_max: maybe(money),
    currency: v.optional(v.pipe(v.string(), v.length(3)), 'USD'),
    url: v.pipe(v.string(), v.regex(/^https?:\/\//, 'Must be a web link'), v.maxLength(2000)),
    snippet: maybe(v.pipe(v.string(), v.maxLength(5000))),
  }),
  v.check(payOrder, 'pay_min cannot be more than pay_max'),
)

export const Credentials = v.object({
  email: v.pipe(v.string(), v.trim(), v.email('Enter a valid email address'), v.toLowerCase()),
  password: v.pipe(v.string(), v.minLength(8, 'Use at least 8 characters'), v.maxLength(200)),
  name: maybe(v.pipe(v.string(), v.trim(), v.maxLength(80))),
})

export async function body<S extends v.GenericSchema>(c: Context, schema: S): Promise<v.InferOutput<S>> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw new ApiError(422, 'Send a JSON body')
  }
  return parse(schema, raw)
}

export function parse<S extends v.GenericSchema>(schema: S, raw: unknown): v.InferOutput<S> {
  const r = v.safeParse(schema, raw)
  if (r.success) return r.output
  const issue = r.issues[0]
  const path = issue.path?.map((p) => p.key).join('.')
  throw new ApiError(422, path ? `${path}: ${issue.message}` : issue.message)
}

export const isUuid = (s: string | undefined): s is string =>
  !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

export function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], name: string): T | null {
  if (value === undefined || value === '') return null
  if (!(allowed as readonly string[]).includes(value)) throw new ApiError(422, `${name}: unknown value`)
  return value as T
}

export function intParam(value: string | undefined, name: string, min: number, max: number): number | null {
  if (value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw new ApiError(422, `${name}: must be ${min}–${max}`)
  return n
}
