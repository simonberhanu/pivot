/** Sign-in endpoints. The browser never talks to Neon Auth directly. */
import { Hono } from 'hono'
import { bearer, ensureProfile, forgetSession, neonAuthCall, rememberSession, userFromSession } from '../auth'
import { authMode } from '../config'
import type { AuthConfig, SessionOut, SessionUser } from '../contract'
import type { Deps } from '../deps'
import { ApiError } from '../errors'
import { Credentials, body } from '../validate'

export function authRoutes(deps: Deps) {
  const r = new Hono()
  const { settings } = deps

  const requireNeon = () => {
    if (authMode(settings) !== 'neon') throw new ApiError(404, 'Sign-in is not enabled on this server')
  }

  async function start(path: string, payload: Record<string, unknown>): Promise<SessionOut> {
    let reply
    try {
      reply = await neonAuthCall(settings, deps.authFetch, path, { body: payload })
    } catch {
      throw new ApiError(503, 'Sign-in service unavailable')
    }
    const u = reply.data?.user as Record<string, unknown> | undefined
    const token = reply.token ?? (reply.data?.token as string | undefined) ?? null
    if (reply.status !== 200 || !u?.id || !token) {
      const message = (reply.data?.message as string) || 'Sign-in failed'
      throw new ApiError(reply.status >= 400 && reply.status < 500 ? (reply.status as 401) : 502, message)
    }
    const user = { id: String(u.id), email: (u.email as string) ?? null, name: (u.name as string) ?? null }
    rememberSession(token, user)
    await ensureProfile(deps.db, user)
    return { token, user }
  }

  r.get('/config', (c) => c.json<AuthConfig>({ mode: authMode(settings), signup_open: settings.signupOpen }))

  r.post('/sign-in', async (c) => {
    requireNeon()
    const b = await body(c, Credentials)
    return c.json(await start('/sign-in/email', { email: b.email, password: b.password }))
  })

  r.post('/sign-up', async (c) => {
    requireNeon()
    if (!settings.signupOpen) throw new ApiError(403, 'Sign-up is closed')
    const b = await body(c, Credentials)
    const name = (b.name || b.email.split('@')[0] || '').trim()
    return c.json(await start('/sign-up/email', { email: b.email, password: b.password, name }), 201)
  })

  r.post('/sign-out', async (c) => {
    requireNeon()
    const token = bearer(c.req.header('authorization'))
    forgetSession(token)
    await neonAuthCall(settings, deps.authFetch, '/sign-out', { body: {}, token }).catch(() => undefined)
    return c.body(null, 204)
  })

  r.get('/me', async (c) => {
    if (authMode(settings) === 'demo') return c.json<SessionUser>({ id: settings.demoUserId, email: null, name: null })
    const u = await userFromSession(settings, deps.authFetch, bearer(c.req.header('authorization')))
    return c.json<SessionUser>(u)
  })

  return r
}
