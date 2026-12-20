import pg from 'pg'
import { type Db, makeDb } from './db'

/** node-postgres executor for local development and tests (not bundled into the function). */
export function pgDb(connectionString: string): Db & { end(): Promise<void>; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString, max: 5, options: '-c timezone=UTC' })
  const db = makeDb(async (sql, params) => {
    const res = await pool.query<{ j: string }>(sql, params)
    return res.rows[0]?.j ?? null
  })
  return { ...db, pool, end: () => pool.end() }
}
