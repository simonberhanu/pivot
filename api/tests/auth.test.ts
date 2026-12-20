/** Neon Auth mode against a fake Neon Auth (Better Auth) server. */
import { describe, expect, it } from 'vitest'
import { SESSION_COOKIE } from '../src/auth'
import { HALCYON, client, json, useDatabase } from './helpers'

useDatabase()
const AUTH = 'https://auth.test/pivot/auth'

function fakeNeonAuth() {
  const users = new Map<string, { id: string; email: string; password: string; name: string }>()
  const sessions = new Map<string, string>()
  const origins: string[] = []
  let n = 0
  const session = (u: { id: string; email: string; name: string }) => {
    const token = `${Math.random().toString(36).slice(2)}.sig`
    sessions.set(token, u.id)
    return new Response(JSON.stringify({ token: token.split('.')[0], user: { id: u.id, email: u.email, name: u.name } }), {
      headers: { 'content-type': 'application/json', 'set-cookie': `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure` },
    })
  }
  const impl: typeof fetch = async (input, init) => {
    origins.push(new Headers(init?.headers).get('origin') ?? '')
    const path = new URL(String(input)).pathname.replace('/pivot/auth', '')
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    const cookie = new Headers(init?.headers).get('cookie') ?? ''
    const token = cookie.startsWith(SESSION_COOKIE + '=') ? cookie.slice(SESSION_COOKIE.length + 1) : ''
    if (path === '/sign-up/email') {
      if (users.has(body.email)) return Response.json({ message: 'User already exists' }, { status: 422 })
      const u = { id: `user_${++n}`, ...body }
      users.set(body.email, u)
      return session(u)
    }
    if (path === '/sign-in/email') {
      const u = users.get(body.email)
      if (!u || u.password !== body.password) return Response.json({ message: 'Invalid email or password' }, { status: 401 })
      return session(u)
    }
    if (path === '/get-session') {
      const uid = sessions.get(token)
      const u = [...users.values()].find((x) => x.id === uid)
      return Response.json(u ? { user: { id: u.id, email: u.email, name: u.name } } : null)
    }
    if (path === '/sign-out') {
      sessions.delete(token)
      return Response.json({ success: true })
    }
    return new Response('not found', { status: 404 })
  }
  return { impl, origins }
}

function neonClient(extra: Record<string, unknown> = {}) {
  const fake = fakeNeonAuth()
  return {
    fake,
    api: client({ authFetch: fake.impl, settings: { neonAuthBaseUrl: AUTH, corsOrigins: ['https://simonberhanu.github.io'], authOrigin: 'https://simonberhanu.github.io', ...extra } }),
  }
}

describe('auth', () => {
  it('demo mode reports itself and has no sign-in', async () => {
    const api = client()
    expect(await json(await api.get('/auth/config'))).toEqual({ mode: 'demo', signup_open: true })
    expect((await api.post('/auth/sign-in', { email: 'a@b.co', password: 'x'.repeat(8) })).status).toBe(404)
  })

  it('sign up, then use the API with the session token', async () => {
    const { api, fake } = neonClient()
    expect((await json(await api.get('/auth/config'))).mode).toBe('neon')
    const r = await api.post('/auth/sign-up', { email: 'Sam@Example.com', password: 'correct-horse', name: 'Sam' })
    expect(r.status).toBe(201)
    const s = await json(r)
    expect(s.token.endsWith('.sig')).toBe(true) // the cookie value, not the bare token
    expect(s.user.email).toBe('sam@example.com')
    expect(fake.origins.at(-1)).toBe('https://simonberhanu.github.io')

    const h = { authorization: `Bearer ${s.token}` }
    expect((await json(await api.get('/pipeline', h))).counts).toEqual({ saved: 0, applied: 0, interview: 0, offer: 0, closed: 0 })
    const me = await json(await api.get('/me', h))
    expect([me.id, me.display_name]).toEqual(['user_1', 'Sam'])
    const created = await api.post('/applications', { title: 'Designer', company_name: 'Acme' }, h)
    expect(created.status).toBe(201)
    // No token, no data; and the demo user's roles stay invisible to this user.
    expect((await api.get(`/applications/${(await json(created)).id}`)).status).toBe(401)
    expect((await api.get(`/applications/${HALCYON}`, h)).status).toBe(404)
  })

  it('requests need a valid session', async () => {
    const { api } = neonClient()
    expect((await api.get('/pipeline')).status).toBe(401)
    expect((await api.get('/pipeline', { authorization: 'Bearer nope' })).status).toBe(401)
  })

  it('wrong password and duplicate sign-up', async () => {
    const { api } = neonClient()
    const creds = { email: 'a@b.co', password: 'password-1' }
    expect((await api.post('/auth/sign-up', creds)).status).toBe(201)
    expect((await json(await api.post('/auth/sign-up', creds))).detail).toBe('User already exists')
    const bad = await api.post('/auth/sign-in', { ...creds, password: 'password-2' })
    expect(bad.status).toBe(401)
    expect((await json(bad)).detail).toBe('Invalid email or password')
    expect((await api.post('/auth/sign-in', { email: 'a@b.co', password: 'short' })).status).toBe(422)
  })

  it('sign-out ends the session', async () => {
    const { api } = neonClient()
    const s = await json(await api.post('/auth/sign-up', { email: 'c@d.co', password: 'password-1' }))
    const h = { authorization: `Bearer ${s.token}` }
    expect((await json(await api.get('/auth/me', h))).email).toBe('c@d.co')
    expect((await api.post('/auth/sign-out', undefined, h)).status).toBe(204)
    expect((await api.get('/pipeline', h)).status).toBe(401)
  })

  it('sign-up can be closed', async () => {
    const { api } = neonClient({ signupOpen: false })
    expect((await api.post('/auth/sign-up', { email: 'e@f.co', password: 'password-1' })).status).toBe(403)
  })

  it('answers CORS preflight for the web app only', async () => {
    const { api } = neonClient()
    const ok = await api.get('/health', { origin: 'https://simonberhanu.github.io' })
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://simonberhanu.github.io')
    const other = await api.get('/health', { origin: 'https://evil.example' })
    expect(other.headers.get('access-control-allow-origin')).toBeNull()
  })
})
