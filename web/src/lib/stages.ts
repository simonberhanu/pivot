import type { CloseReason, OpenStage, Stage, TaskKind } from '@/api/types'

export const OPEN_STAGES: OpenStage[] = ['saved', 'applied', 'interview', 'offer']

export const STAGE_LABEL: Record<Stage, string> = {
  saved: 'Saved',
  applied: 'Applied',
  interview: 'Interview',
  offer: 'Offer',
  closed: 'Closed',
}

export const GROUP_LABEL: Record<Stage, string> = {
  saved: 'Saved',
  applied: 'Applied',
  interview: 'Interviews',
  offer: 'Offers',
  closed: 'Closed',
}

export const CLOSE_REASONS: { id: CloseReason; label: string }[] = [
  { id: 'rejected', label: 'Rejected' },
  { id: 'withdrawn', label: 'I withdrew' },
  { id: 'declined', label: 'Declined the offer' },
  { id: 'accepted', label: 'Accepted the offer' },
  { id: 'ghosted', label: 'No response' },
]

/** Index on the four-step track; closed roles keep no position. */
export function stageIndex(stage: Stage): number {
  return stage === 'closed' ? -1 : OPEN_STAGES.indexOf(stage)
}

export const TASK_KIND: Record<TaskKind | 'interview', { label: string; tag: string; scope: string }> = {
  prep: { label: 'Prep', tag: 'Prep', scope: 'stage-interview' },
  follow_up: { label: 'Follow-ups', tag: 'Follow-up', scope: 'stage-applied' },
  deadline: { label: 'Deadlines', tag: 'Deadline', scope: 'stage-deadline' },
  other: { label: 'Other', tag: 'Task', scope: 'stage-saved' },
  interview: { label: 'Interviews', tag: 'Interview', scope: 'stage-interview' },
}

export const WORK_MODE_LABEL = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' } as const

export const EMPLOYMENT_LABEL = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
} as const
