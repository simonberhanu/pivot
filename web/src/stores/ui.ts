import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { Stage, Theme, WorkMode } from '@/api/types'

export type Appearance = 'system' | 'dark' | 'light'
/** The look Pivot uses when it's dark. Light mode always uses the one light palette. */
export type DarkStyle = Exclude<Theme, 'light'>

export const DARK_STYLES: { id: DarkStyle; name: string; note: string; swatches: string[] }[] = [
  { id: 'neon-cobalt', name: 'Neon Cobalt', note: 'Electric blue on near-black', swatches: ['#4D7CFF', '#00F0D0', '#39FF88'] },
  { id: 'neon-synth', name: 'Synthwave', note: 'Magenta and cyan on violet', swatches: ['#FF2BD6', '#00E5FF', '#FFD60A'] },
  { id: 'neon-signal', name: 'Signal', note: 'Hot pink, cyan and mint', swatches: ['#FF3864', '#2DE2E6', '#00FF9C'] },
  { id: 'neon-acid', name: 'Acid', note: 'Lime on black', swatches: ['#C6FF00', '#FF3DF2', '#FFB21A'] },
  { id: 'dark', name: 'Classic', note: 'Calm, no glow', swatches: ['#2F55D4', '#0F9488', '#1E9E63'] },
]

export const APPEARANCES: { id: Appearance; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
]

const STYLE_KEY = 'pivot.theme'
const APPEARANCE_KEY = 'pivot.appearance'

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const v = localStorage.getItem(key) as T | null
  return v && allowed.includes(v) ? v : fallback
}

export const useUi = defineStore('ui', () => {
  const style = ref<DarkStyle>(read(STYLE_KEY, DARK_STYLES.map((s) => s.id), 'neon-cobalt'))
  const appearance = ref<Appearance>(read(APPEARANCE_KEY, ['system', 'dark', 'light'] as const, 'system'))
  const stageFilter = ref<Stage | null>(null)
  const workMode = ref<WorkMode | null>(null)
  const message = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  // Follow the phone's light/dark setting while appearance is "system".
  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  const systemDark = ref(media ? media.matches : true)
  media?.addEventListener('change', (e) => (systemDark.value = e.matches))

  const isDark = computed(() => (appearance.value === 'system' ? systemDark.value : appearance.value === 'dark'))
  /** The palette actually applied: <html data-theme="…">. */
  const theme = computed<Theme>(() => (isDark.value ? style.value : 'light'))

  watch(
    theme,
    (t) => {
      document.documentElement.dataset.theme = t
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#05070D')
    },
    { immediate: true },
  )
  watch(style, (s) => localStorage.setItem(STYLE_KEY, s))
  watch(appearance, (a) => localStorage.setItem(APPEARANCE_KEY, a))

  /** Quick switch: pin the opposite of what's showing now. */
  function toggleDark() {
    appearance.value = isDark.value ? 'light' : 'dark'
  }

  function toast(text: string) {
    message.value = text
    clearTimeout(timer)
    timer = setTimeout(() => (message.value = null), 4000)
  }

  function toggleStage(stage: Stage) {
    stageFilter.value = stageFilter.value === stage ? null : stage
  }

  return { style, appearance, isDark, theme, toggleDark, stageFilter, workMode, message, toast, toggleStage }
})
