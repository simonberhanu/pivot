/**
 * Database access. Every statement comes back as JSON built by Postgres itself (json_agg), so
 * types are predictable whichever driver runs it: dates are "YYYY-MM-DD", timestamps ISO strings,
 * nested objects are already objects.
 *
 * - httpDb: Neon's SQL-over-HTTPS endpoint, used in Neon Functions (no driver, no sockets).
 * - pgDb (db-pg.ts): node-postgres, used for local development and tests.
 */

export type Row = Record<string, unknown>

export interface Db {
  /** A SELECT, or one INSERT/UPDATE/DELETE … RETURNING. Rows as objects. */
  q<T = Row>(sql: string, params?: unknown[]): Promise<T[]>
  /** A statement that already returns a single text column `j` holding a JSON array. */
  json<T = Row>(sql: string, params?: unknown[]): Promise<T[]>
}

/** Executors only need to run SQL that returns one row with a text column `j`. */
export type RunJ = (sql: string, params: unknown[]) => Promise<string | null>

export function wrap(sql: string): string {
  const s = sql.trim()
  if (/^(select|with)\b/i.test(s)) return `select coalesce(json_agg(t), '[]')::text as j from (${s}) t`
  return `with t as (${s}) select coalesce(json_agg(t), '[]')::text as j from t`
}

export function makeDb(run: RunJ): Db {
  const parse = (text: string | null) => (text ? JSON.parse(text) : [])
  return {
    async q(sql, params = []) {
      return parse(await run(wrap(sql), params))
    },
    async json(sql, params = []) {
      return parse(await run(sql, params))
    },
  }
}

/** Postgres array literal for text[] params; objects as JSON. */
function httpParam(v: unknown): unknown {
  if (v === null || v === undefined) return null
  if (Array.isArray(v)) return '{' + v.map((x) => '"' + String(x).replace(/[\\"]/g, '\\$&') + '"').join(',') + '}'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export class DbError extends Error {}

/** Neon serverless SQL over HTTPS (the same endpoint @neondatabase/serverless uses). */
export function httpDb(connectionString: string, fetchImpl: typeof fetch = fetch): Db {
  const host = new URL(connectionString).hostname
  const endpoint = `https://${host.replace(/^([^.]+?)(-pooler)?\./, 'api.')}/sql`
  return makeDb(async (sql, params) => {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'neon-connection-string': connectionString },
      body: JSON.stringify({ query: sql, params: params.map(httpParam) }),
    })
    const data = (await res.json().catch(() => ({}))) as { rows?: { j: string }[]; message?: string; code?: string }
    if (!res.ok) throw new DbError(data.message || `SQL error (${res.status})`)
    return data.rows?.[0]?.j ?? null
  })
}
