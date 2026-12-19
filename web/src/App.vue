<script setup lang="ts">
import { watch } from 'vue'
import { useMe } from '@/api/queries'
import BottomNav from '@/components/layout/BottomNav.vue'
import { useUi } from '@/stores/ui'

const ui = useUi()
const me = useMe()
// The profile's saved theme wins once it loads (so it follows you across devices).
const stop = watch(
  () => me.data.value?.theme,
  (t) => {
    if (t) {
      ui.theme = t
      stop()
    }
  },
)
</script>

<template>
  <div class="app">
    <RouterView />
    <BottomNav />
    <div class="toast-wrap" aria-live="polite">
      <div v-if="ui.message" class="toast" role="status">{{ ui.message }}</div>
    </div>
  </div>
</template>

<style scoped>
.toast-wrap {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--nav-h) + var(--safe-bottom) + 12px);
  width: calc(100% - 32px);
  max-width: 448px;
  z-index: 30;
  pointer-events: none;
}
.toast {
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35), var(--card-glow);
  font-size: 14px;
  line-height: 1.4;
}
</style>
