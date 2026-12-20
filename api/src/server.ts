/** Local development server: `npm run dev` (reads api/.env). */
import { serve } from '@hono/node-server'
import { createApp } from './app'
import { settingsFromEnv } from './config'
import { httpDb } from './db'
import { pgDb } from './db-pg'

try {
  process.loadEnvFile?.('.env')
} catch {
  /* no .env: use the shell's environment */
}

const url = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/pivot'
// Local Postgres → node-postgres; a Neon URL → the same HTTPS path the function uses.
const local = /localhost|127\.0\.0\.1/.test(url)
const db = local ? pgDb(url) : httpDb(url)
const port = Number(process.env.PORT ?? 8000)
serve({ fetch: createApp({ db, settings: settingsFromEnv(), fetch, authFetch: fetch }).fetch, port })
console.log(`Pivot API on http://localhost:${port}/api (${local ? 'local Postgres' : 'Neon over HTTPS'})`)
