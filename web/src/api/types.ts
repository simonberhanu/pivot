import type { components } from './schema'

type S = components['schemas']

export type Stage = 'saved' | 'applied' | 'interview' | 'offer' | 'closed'
export type OpenStage = Exclude<Stage, 'closed'>
export type CloseReason = 'rejected' | 'withdrawn' | 'declined' | 'accepted' | 'ghosted'
export type WorkMode = 'remote' | 'hybrid' | 'onsite'
export type TaskKind = 'prep' | 'follow_up' | 'deadline' | 'other'
export type Theme = 'dark' | 'light' | 'neon-cobalt' | 'neon-synth' | 'neon-signal' | 'neon-acid'

export type ApplicationCard = S['ApplicationCard']
export type ApplicationDetail = S['ApplicationDetail']
export type ApplicationCreate = S['ApplicationCreate']
export type ApplicationUpdate = S['ApplicationUpdate']
export type Interview = S['InterviewOut']
export type InterviewCreate = S['InterviewCreate']
export type Offer = S['OfferOut']
export type OfferUpsert = S['OfferUpsert']
export type Note = S['NoteOut']
export type Contact = S['ContactOut']
export type LinkedContact = S['LinkedContact']
export type ContactLinkCreate = S['ContactLinkCreate']
export type Task = S['TaskOut']
export type TaskCreate = S['TaskCreate']
export type TaskUpdate = S['TaskUpdate']
export type Pipeline = S['PipelineOut']
export type Planner = S['PlannerOut']
export type PlannerItem = S['PlannerItem']
export type Lead = S['LeadOut']
export type LeadList = S['LeadList']
export type Company = S['CompanyOut']
export type CompanyCreate = S['CompanyCreate']
export type CompanyUpdate = S['CompanyUpdate']
export type ImportResult = S['ImportResult']
export type RefreshResult = S['RefreshResult']
export type Profile = S['ProfileOut']
export type ProfileUpdate = S['ProfileUpdate']
export type SearchResult = S['SearchOut']
export type StageChange = S['StageChange']
export type AuthConfig = S['AuthConfig']
export type SessionOut = S['SessionOut']
export type SessionUser = S['SessionUser']
