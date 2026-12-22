/**
 * The API's response and request shapes. The web app imports these types directly
 * (web/src/api/types.ts), so the two sides can't drift apart.
 */

export type Stage = 'saved' | 'applied' | 'interview' | 'offer' | 'closed'
export type CloseReason = 'rejected' | 'withdrawn' | 'declined' | 'accepted' | 'ghosted'
export type WorkMode = 'remote' | 'hybrid' | 'onsite'
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship'
export type InterviewKind = 'phone' | 'video' | 'onsite' | 'take_home' | 'panel'
export type TaskKind = 'prep' | 'follow_up' | 'deadline' | 'other'
export type Relation = 'recruiter' | 'hiring_manager' | 'referrer' | 'interviewer' | 'other'
export type Theme = 'dark' | 'light' | 'neon-cobalt' | 'neon-synth' | 'neon-signal' | 'neon-acid'
export type AtsProvider = 'greenhouse' | 'lever' | 'ashby'

/** "YYYY-MM-DD" */
export type DateStr = string
/** ISO 8601 timestamp */
export type Instant = string

export interface CompanyRef {
  id: string
  name: string
}

export interface Company extends CompanyRef {
  website: string | null
  ats_provider: AtsProvider | null
  ats_slug: string | null
  followed: boolean
  last_synced_at: Instant | null
}

export interface Interview {
  id: string
  round: number
  title: string
  kind: InterviewKind
  starts_at: Instant | null
  duration_min: number | null
  location: string | null
  status: 'scheduled' | 'completed' | 'cancelled'
  notes: string | null
}

export interface Offer {
  base_salary: number | null
  currency: string
  bonus: string | null
  equity: string | null
  start_date: DateStr | null
  respond_by: DateStr | null
  status: 'pending' | 'negotiating' | 'accepted' | 'declined'
  notes: string | null
}

export interface ApplicationCard {
  id: string
  title: string
  stage: Stage
  close_reason: CloseReason | null
  company: CompanyRef
  location: string | null
  work_mode: WorkMode | null
  pay_min: number | null
  pay_max: number | null
  currency: string
  source: string | null
  applied_on: DateStr | null
  follow_up_on: DateStr | null
  stage_changed_at: Instant
  days_in_stage: number
  next_interview: Interview | null
  offer: Offer | null
}

export interface Note {
  id: string
  body_md: string
  pinned: boolean
  created_at: Instant
  updated_at: Instant
}

export interface Contact {
  id: string
  name: string
  title: string | null
  email: string | null
  phone: string | null
  linkedin_url: string | null
  notes: string | null
  last_contacted_on: DateStr | null
  company: CompanyRef | null
}

export interface LinkedContact {
  relation: Relation
  contact: Contact
}

export interface AppRef {
  id: string
  title: string
  company_name: string
  stage: Stage
}

export interface Task {
  id: string
  title: string
  kind: TaskKind
  due_on: DateStr | null
  /** "HH:MM:SS" */
  due_time: string | null
  remind_at: Instant | null
  completed_at: Instant | null
  interview_id: string | null
  application: AppRef | null
}

export interface StageEvent {
  from_stage: Stage | null
  to_stage: Stage
  note: string | null
  occurred_at: Instant
}

export interface ApplicationDetail extends ApplicationCard {
  employment_type: EmploymentType | null
  job_url: string | null
  description_md: string | null
  created_at: Instant
  interviews: Interview[]
  notes: Note[]
  contacts: LinkedContact[]
  tasks: Task[]
  stage_history: StageEvent[]
}

export interface StageCounts {
  saved: number
  applied: number
  interview: number
  offer: number
  closed: number
}

export interface Pipeline {
  today: DateStr
  counts: StageCounts
  groups: { interview: ApplicationCard[]; offer: ApplicationCard[]; applied: ApplicationCard[]; saved: ApplicationCard[] }
  upcoming: Task[]
}

export interface PlannerItem {
  type: 'task' | 'interview'
  id: string
  title: string
  kind: TaskKind | 'interview'
  date: DateStr
  time: string | null
  done: boolean
  application: AppRef | null
  detail: string | null
}

export interface Planner {
  today: DateStr
  start: DateStr
  end: DateStr
  overdue: PlannerItem[]
  days: { date: DateStr; items: PlannerItem[] }[]
  completed_this_week: number
}

export interface Lead {
  id: string
  title: string
  company: CompanyRef
  location: string | null
  work_mode: WorkMode | null
  pay_min: number | null
  pay_max: number | null
  currency: string | null
  url: string | null
  posted_at: Instant | null
  status: 'new' | 'dismissed' | 'saved'
  application_id: string | null
  is_new: boolean
}

export interface LeadList {
  followed_companies: number
  last_synced_at: Instant | null
  leads: Lead[]
}

export interface JobDraft {
  title: string | null
  company_name: string | null
  location: string | null
  work_mode: WorkMode | null
  employment_type: EmploymentType | null
  pay_min: number | null
  pay_max: number | null
  currency: string | null
  description_md: string | null
  job_url: string
  posted_at: Instant | null
}

export interface ImportResult {
  draft: JobDraft
  application: ApplicationCard | null
  /** Set when the page couldn't be read: show the draft in a form and explain with this message. */
  needs_details: string | null
}

export interface JobConnection {
  connected: boolean
  country: string
}

/** One Adzuna search result. */
export interface JobResult {
  id: string
  title: string
  company_name: string
  location: string | null
  work_mode: WorkMode | null
  employment_type: EmploymentType | null
  pay_min: number | null
  pay_max: number | null
  /** Adzuna guessed the pay; the employer didn't state it. */
  pay_estimated: boolean
  currency: string
  url: string
  posted_at: Instant | null
  snippet: string | null
  /** The role in your pipeline, when this job is already saved. */
  application_id: string | null
}

export interface JobSearch {
  total: number
  next_page: number | null
  jobs: JobResult[]
}

export interface JobSave extends Partial<Pick<JobResult, 'location' | 'work_mode' | 'employment_type' | 'pay_min' | 'pay_max' | 'currency' | 'snippet'>> {
  title: string
  company_name: string
  url: string
}

export interface RefreshResult {
  companies: number
  new_leads: number
  errors: string[]
}

export interface Profile {
  id: string
  display_name: string | null
  headline: string | null
  timezone: string
  theme: Theme
  follow_up_days: number
}

export interface SearchResult {
  applications: ApplicationCard[]
  contacts: Contact[]
}

export interface AuthConfig {
  mode: 'neon' | 'demo'
  signup_open: boolean
}

export interface SessionUser {
  id: string
  email: string | null
  name: string | null
}

export interface SessionOut {
  token: string
  user: SessionUser
}

// ---------- request bodies ----------

export interface ApplicationCreate {
  title: string
  company_name: string
  stage?: Exclude<Stage, 'closed'>
  location?: string | null
  work_mode?: WorkMode | null
  employment_type?: EmploymentType | null
  pay_min?: number | null
  pay_max?: number | null
  currency?: string
  job_url?: string | null
  source?: string | null
  description_md?: string | null
  applied_on?: DateStr | null
  follow_up_on?: DateStr | null
}

export type ApplicationUpdate = Partial<Omit<ApplicationCreate, 'stage'>> & { sort_order?: number }

export interface StageChange {
  to: Stage
  close_reason?: CloseReason | null
  note?: string | null
}

export interface InterviewCreate {
  round?: number | null
  title: string
  kind?: InterviewKind
  starts_at?: Instant | null
  duration_min?: number | null
  location?: string | null
  notes?: string | null
}

export interface OfferUpsert {
  base_salary?: number | null
  currency?: string
  bonus?: string | null
  equity?: string | null
  start_date?: DateStr | null
  respond_by?: DateStr | null
  status?: Offer['status']
  notes?: string | null
}

export interface ContactCreate {
  name: string
  title?: string | null
  email?: string | null
  phone?: string | null
  linkedin_url?: string | null
  notes?: string | null
  last_contacted_on?: DateStr | null
  company_id?: string | null
}

export interface ContactLinkCreate {
  relation?: Relation
  contact_id?: string | null
  contact?: ContactCreate | null
}

export interface TaskCreate {
  title: string
  kind?: TaskKind
  due_on?: DateStr | null
  due_time?: string | null
  remind_at?: Instant | null
  application_id?: string | null
  interview_id?: string | null
}

export interface TaskUpdate {
  title?: string
  kind?: TaskKind
  due_on?: DateStr | null
  due_time?: string | null
  remind_at?: Instant | null
  done?: boolean
}

export interface ProfileUpdate {
  display_name?: string | null
  headline?: string | null
  timezone?: string
  theme?: Theme
  follow_up_days?: number
}

export interface CompanyCreate {
  name: string
  website?: string | null
  ats_provider?: AtsProvider | null
  ats_slug?: string | null
  followed?: boolean
}

export type CompanyUpdate = Partial<CompanyCreate>
