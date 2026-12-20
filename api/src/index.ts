/** Neon Function entry point. Neon injects DATABASE_URL and NEON_AUTH_BASE_URL. */
import { createApp } from './app'
import { settingsFromEnv } from './config'
import { httpDb } from './db'

const app = createApp({
  db: httpDb(process.env.DATABASE_URL!),
  settings: settingsFromEnv(),
  fetch: (...a) => fetch(...a),
  authFetch: (...a) => fetch(...a),
})

export default app
