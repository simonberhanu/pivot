import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach } from 'vitest'
import { createApp } from '../src/app'
import { clearSessions, forgetKnownUsers } from '../src/auth'
import { type Settings, settingsFromEnv } from '../src/config'
import { pgDb } from '../src/db-pg'
import type { Deps } from '../src/deps'
import { splitSql } from '../scripts/sql'

const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/pivot_test'
export const db = pgDb(url)
const MIGRATIONS = join(import.meta.dirname, '..', 'migrations')
const SCHEMA = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  .flatMap((f) => splitSql(readFileSync(join(MIGRATIONS, f), 'utf8')))
const SEED = splitSql(readFileSync(join(import.meta.dirname, '..', 'seed.sql'), 'utf8'))

export const HALCYON = '20000000-0000-0000-0000-000000000001'
export const NORTHWIND = '20000000-0000-0000-0000-000000000003'
export const LUMEN = '20000000-0000-0000-0000-000000000004'
export const BRIGHTLINE_SAVED = '20000000-0000-0000-0000-000000000007'

let schemaReady = false

/** Fresh schema once per file, demo data before every test. */
export function useDatabase() {
  beforeAll(async () => {
    if (!schemaReady) {
      await db.pool.query('drop schema public cascade')
      await db.pool.query('create schema public')
      for (const s of SCHEMA) await db.pool.query(s)
      schemaReady = true
    }
  })
  beforeEach(async () => {
    await db.pool.query("delete from profiles where id <> 'demo-user'")
    for (const s of SEED) await db.pool.query(s)
    clearSessions()
    forgetKnownUsers()
  })
  afterAll(async () => {
    /* pool is shared across the file; vitest tears the process down */
  })
}

export interface Client {
  get(path: string, headers?: Record<string, string>): Promise<Response>
  post(path: string, json?: unknown, headers?: Record<string, string>): Promise<Response>
  patch(path: string, json?: unknown, headers?: Record<string, string>): Promise<Response>
  put(path: string, json?: unknown, headers?: Record<string, string>): Promise<Response>
  del(path: string, headers?: Record<string, string>): Promise<Response>
}

export function client(overrides: Partial<Omit<Deps, 'settings'>> & { settings?: Partial<Settings> } = {}): Client {
  const settings = { ...settingsFromEnv({}), neonAuthBaseUrl: '', ...overrides.settings }
  const app = createApp({ db, fetch, authFetch: fetch, ...overrides, settings })
  const call = async (method: string, path: string, json?: unknown, headers: Record<string, string> = {}) =>
    app.request(`/api${path}`, {
      method,
      headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : undefined,
    })
  return {
    get: (p, h) => call('GET', p, undefined, h),
    post: (p, j, h) => call('POST', p, j, h),
    patch: (p, j, h) => call('PATCH', p, j, h),
    put: (p, j, h) => call('PUT', p, j, h),
    del: (p, h) => call('DELETE', p, undefined, h),
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const json = async (r: Response): Promise<any> => r.json()
