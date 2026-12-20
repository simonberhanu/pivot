/** Settings come from environment variables (Neon injects DATABASE_URL and NEON_AUTH_BASE_URL into functions). */

export type AuthMode = 'neon' | 'demo'

export interface Settings {
  corsOrigins: string[]
  /** Neon Auth (Better Auth) base URL. Empty → single-user demo mode. */
  neonAuthBaseUrl: string
  /** Origin sent to Neon Auth on the browser's behalf; must be a trusted origin there. */
  authOrigin: string
  signupOpen: boolean
  demoUserId: string
  fetchTimeoutMs: number
  fetchMaxBytes: number
}

export function settingsFromEnv(env: Record<string, string | undefined> = process.env): Settings {
  const corsOrigins = (env.CORS_ORIGINS ?? 'https://simonberhanu.github.io,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return {
    corsOrigins,
    neonAuthBaseUrl: (env.NEON_AUTH_BASE_URL ?? '').replace(/\/$/, ''),
    authOrigin: env.AUTH_ORIGIN || corsOrigins[0] || '',
    signupOpen: (env.SIGNUP_OPEN ?? 'true').toLowerCase() !== 'false',
    demoUserId: env.DEMO_USER_ID || 'demo-user',
    fetchTimeoutMs: Number(env.FETCH_TIMEOUT_MS ?? 10_000),
    fetchMaxBytes: Number(env.FETCH_MAX_BYTES ?? 2_000_000),
  }
}

export const authMode = (s: Settings): AuthMode => (s.neonAuthBaseUrl ? 'neon' : 'demo')
