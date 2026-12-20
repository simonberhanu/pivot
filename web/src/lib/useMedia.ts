import { onBeforeUnmount, ref } from 'vue'

export const DESKTOP_QUERY = '(min-width: 1024px)'

/** True while the window is desktop-wide (matches the CSS breakpoint in base.css). */
export function useIsDesktop() {
  const mq = window.matchMedia?.(DESKTOP_QUERY)
  const isDesktop = ref(mq ? mq.matches : false)
  const update = (e: MediaQueryListEvent) => (isDesktop.value = e.matches)
  mq?.addEventListener('change', update)
  onBeforeUnmount(() => mq?.removeEventListener('change', update))
  return isDesktop
}
