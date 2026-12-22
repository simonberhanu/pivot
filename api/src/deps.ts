import type { MiddlewareHandler } from 'hono'
import { type AuthUser, resolveUser } from './auth'
import type { Settings } from './config'
import type { Db } from './db'
import { getProfile } from './services/common'
import { validZone } from './services/dates'

export interface Deps {
  db: Db
  settings: Settings
  /** Outbound fetch for link import and job boards (tests swap it). */
  fetch: typeof fetch
  /** DNS lookup for link import (tests swap it; defaults to the system resolver). */
  resolve?: (host: string) => Promise<string[]>
  /** Fetch used to reach Neon Auth (tests swap in a fake). */
  authFetch: typeof fetch
}

export type AppEnv = { Variables: { user: AuthUser } }

export const requireUser =
  (deps: Deps): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    c.set('user', await resolveUser(deps.settings, deps.authFetch, deps.db, c.req.header('authorization')))
    await next()
  }

/** What stage changes need to know about the user. */
export async function stageCtx(deps: Deps, userId: string) {
  const p = await getProfile(deps.db, userId)
  return { db: deps.db, userId, timezone: validZone(p.timezone), followUpDays: p.follow_up_days }
}
