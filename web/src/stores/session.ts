import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/api/client'
import type { AuthConfig, SessionOut, SessionUser } from '@/api/types'

const KEY = 'pivot.session'

function load(): { token: string; user: SessionUser } | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

export const useSession = defineStore('session', () => {
  const saved = load()
  const token = ref<string | null>(saved?.token ?? null)
  const user = ref<SessionUser | null>(saved?.user ?? null)
  const config = ref<AuthConfig | null>(null)
  let configLoad: Promise<AuthConfig> | null = null

  const needsSignIn = computed(() => config.value !== null && config.value.mode !== 'demo' && !token.value)

  function loadConfig(): Promise<AuthConfig> {
    configLoad ??= api<AuthConfig>('/auth/config')
      .then((c) => (config.value = c))
      .catch((err) => {
        configLoad = null
        throw err
      })
    return configLoad
  }

  function store(s: SessionOut | null) {
    token.value = s?.token ?? null
    user.value = s?.user ?? null
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  }

  async function signIn(email: string, password: string) {
    store(await api<SessionOut>('/auth/sign-in', { method: 'POST', json: { email, password } }))
  }

  async function signUp(email: string, password: string, name: string) {
    store(await api<SessionOut>('/auth/sign-up', { method: 'POST', json: { email, password, name: name || null } }))
    // New accounts start in UTC; use this device's zone so "today" and interview times are right.
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (timezone) await api('/me', { method: 'PATCH', json: { timezone } }).catch(() => undefined)
  }

  async function signOut() {
    const had = token.value
    store(null)
    if (had) await api<void>('/auth/sign-out', { method: 'POST', headers: { Authorization: `Bearer ${had}` } }).catch(() => {})
  }

  return { token, user, config, needsSignIn, loadConfig, signIn, signUp, signOut, clear: () => store(null) }
})
