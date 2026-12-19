import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { Stage, Theme, WorkMode } from '@/api/types'

export const THEMES: { id: Theme; name: string; note: string; swatches: string[] }[] = [
  { id: 'neon-cobalt', name: 'Neon Cobalt', note: 'Electric blue on near-black', swatches: ['#4D7CFF', '#00F0D0', '#39FF88'] },
  { id: 'neon-synth', name: 'Synthwave', note: 'Magenta and cyan on violet', swatches: ['#FF2BD6', '#00E5FF', '#FFD60A'] },
  { id: 'neon-signal', name: 'Signal', note: 'Hot pink, cyan and mint', swatches: ['#FF3864', '#2DE2E6', '#00FF9C'] },
  { id: 'neon-acid', name: 'Acid', note: 'Lime on black', swatches: ['#C6FF00', '#FF3DF2', '#FFB21A'] },
  { id: 'dark', name: 'Dark', note: 'Calm, no glow', swatches: ['#2F55D4', '#0F9488', '#1E9E63'] },
  { id: 'light', name: 'Light', note: 'Paper white', swatches: ['#2F55D4', '#0F9488', '#1E9E63'] },
]

const THEME_KEY = 'pivot.theme'

function initialTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY) as Theme | null
  return saved && THEMES.some((t) => t.id === saved) ? saved : 'neon-cobalt'
}

export const useUi = defineStore('ui', () => {
  const theme = ref<Theme>(initialTheme())
  const stageFilter = ref<Stage | null>(null)
  const workMode = ref<WorkMode | null>(null)
  const message = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(
    theme,
    (t) => {
      document.documentElement.dataset.theme = t
      localStorage.setItem(THEME_KEY, t)
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#05070D')
    },
    { immediate: true },
  )

  function toast(text: string) {
    message.value = text
    clearTimeout(timer)
    timer = setTimeout(() => (message.value = null), 4000)
  }

  function toggleStage(stage: Stage) {
    stageFilter.value = stageFilter.value === stage ? null : stage
  }

  return { theme, stageFilter, workMode, message, toast, toggleStage }
})
