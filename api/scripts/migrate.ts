/**
 * Apply migrations/*.sql in order, once each (tracked in schema_migrations).
 * `npm run db:migrate` with DATABASE_URL set (local Postgres or a Neon direct connection string).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { splitSql } from './sql'

try {
  process.loadEnvFile?.('.env')
} catch {
  /* optional */
}

const dir = join(import.meta.dirname, '..', 'migrations')
const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL })
await client.connect()
await client.query('create table if not exists schema_migrations (version text primary key, applied_at timestamptz not null default now())')
// Databases created by the earlier Python/Alembic API already have 0001.
const alembic = await client.query(`select to_regclass('alembic_version') is not null as present`)
if (alembic.rows[0].present) {
  await client.query(`insert into schema_migrations (version) select '0001_initial' from alembic_version where version_num = '0001' on conflict do nothing`)
}
const done = new Set((await client.query('select version from schema_migrations')).rows.map((r) => r.version))
for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  const version = file.replace(/\.sql$/, '')
  if (done.has(version)) continue
  await client.query('begin')
  for (const stmt of splitSql(readFileSync(join(dir, file), 'utf8'))) await client.query(stmt)
  await client.query('insert into schema_migrations (version) values ($1)', [version])
  await client.query('commit')
  console.log(`applied ${version}`)
}
await client.end()
console.log('schema is up to date')
