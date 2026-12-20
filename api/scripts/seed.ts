/** Load demo data for user "demo-user": `npm run db:seed` (replaces only that user's rows). */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { splitSql } from './sql'

try {
  process.loadEnvFile?.('.env')
} catch {
  /* optional */
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query('begin')
for (const stmt of splitSql(readFileSync(join(import.meta.dirname, '..', 'seed.sql'), 'utf8'))) await client.query(stmt)
await client.query('commit')
await client.end()
console.log("Seeded demo data for user 'demo-user'.")
