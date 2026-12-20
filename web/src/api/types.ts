/** API shapes, straight from the API's own source (api/src/contract.ts), so both sides always agree. */
export type * from '@api/contract'
import type { Stage } from '@api/contract'

export type OpenStage = Exclude<Stage, 'closed'>
