/** Thin fetch wrapper. All paths are relative to VITE_API_URL (default /api, proxied in dev). */

const BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')

let tokenProvider: (() => Promise<string | null> | string | null) | null = null

/** Hook for an auth library (e.g. Neon Auth): return the current access token. */
export function setTokenProvider(fn: typeof tokenProvider) {
  tokenProvider = fn
}

let onUnauthorized: (() => void) | null = null

/** Called when the API answers 401 to a request that carried a token (the session ended). */
export function setUnauthorizedHandler(fn: typeof onUnauthorized) {
  onUnauthorized = fn
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

function describe(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, '')
  }
  return status >= 500 ? 'Something went wrong on the server' : `Request failed (${status})`
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.json !== undefined) headers.set('Content-Type', 'application/json')
  const token = tokenProvider ? await tokenProvider() : null
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let res: Response
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    })
  } catch {
    throw new ApiError(0, "Can't reach the Pivot API")
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  if (res.status === 401 && token && !path.startsWith('/auth/sign-')) onUnauthorized?.()
  if (!res.ok) throw new ApiError(res.status, describe(body, res.status))
  return body as T
}

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
