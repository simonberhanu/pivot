/**
 * Who is calling.
 *
 * neon: users sign in through this API (routes/auth.ts), which calls Neon Auth (Better Auth)
 *       server-side and returns the session token; the browser sends it as `Authorization: Bearer`.
 *       Signing in server-side keeps working on iPhone, where Safari blocks Neon Auth's cookie.
 * demo: no NEON_AUTH_BASE_URL — everything belongs to DEMO_USER_ID (local development, tests).
 */
import type { Db } from './db'
import { type Settings, authMode } from './config'
import { ApiError } from './errors'

export const SESSION_COOKIE = '__Secure-neon-auth.session_token'
const SESSION_TTL_MS = 5 * 60_000

export interface AuthUser {
  id: string
  email: string | null
  name: string | null
}

export interface AuthReply {
  status: number
  data: Record<string, unknown> | null
  token: string | null
}

export async function neonAuthCall(
  settings: Settings,
  fetchImpl: typeof fetch,
  path: string,
  opts: { body?: unknown; token?: string } = {},
): Promise<AuthReply> {
  const headers: Record<string, string> = { origin: settings.authOrigin }
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  if (opts.token) headers.cookie = `${SESSION_COOKIE}=${opts.token}`
  const res = await fetchImpl(settings.neonAuthBaseUrl + path, {
    method: opts.body !== undefined ? 'POST' : 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  })
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') ?? '']
  const cookie = cookies.find((c) => c.startsWith(SESSION_COOKIE + '='))
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
  return {
    status: res.status,
    data: data && typeof data === 'object' ? data : null,
    token: cookie ? cookie.slice(SESSION_COOKIE.length + 1).split(';')[0] : null,
  }
}

const sessions = new Map<string, { user: AuthUser; until: number }>()
export const rememberSession = (token: string, user: AuthUser) =>
  sessions.set(token, { user, until: Date.now() + SESSION_TTL_MS })
export const forgetSession = (token: string) => sessions.delete(token)
export const clearSessions = () => sessions.clear()

export function bearer(header: string | undefined): string {
  if (!header || !header.toLowerCase().startsWith('bearer ')) throw new ApiError(401, 'Sign in to continue')
  return header.slice(7).trim()
}

export async function userFromSession(settings: Settings, fetchImpl: typeof fetch, token: string): Promise<AuthUser> {
  const hit = sessions.get(token)
  if (hit && hit.until > Date.now()) return hit.user
  let reply: AuthReply
  try {
    reply = await neonAuthCall(settings, fetchImpl, '/get-session', { token })
  } catch {
    throw new ApiError(503, 'Sign-in service unavailable')
  }
  const u = reply.status === 200 ? (reply.data?.user as Record<string, unknown> | undefined) : undefined
  if (!u?.id) {
    forgetSession(token)
    throw new ApiError(401, 'Signed out')
  }
  const user: AuthUser = { id: String(u.id), email: (u.email as string) ?? null, name: (u.name as string) ?? null }
  rememberSession(token, user)
  return user
}

const knownUsers = new Set<string>()

export async function ensureProfile(db: Db, user: AuthUser): Promise<void> {
  if (knownUsers.has(user.id)) return
  const name = user.name || (user.email ? user.email.split('@')[0] : null)
  await db.q('insert into profiles (id, display_name) values ($1, $2) on conflict (id) do nothing returning id', [
    user.id,
    name,
  ])
  knownUsers.add(user.id)
}

export const forgetKnownUsers = () => knownUsers.clear()

export async function resolveUser(
  settings: Settings,
  fetchImpl: typeof fetch,
  db: Db,
  authorization: string | undefined,
): Promise<AuthUser> {
  const user =
    authMode(settings) === 'neon'
      ? await userFromSession(settings, fetchImpl, bearer(authorization))
      : { id: settings.demoUserId, email: null, name: null }
  await ensureProfile(db, user)
  return user
}
