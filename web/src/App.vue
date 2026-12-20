<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useMe } from '@/api/queries'
import BottomNav from '@/components/layout/BottomNav.vue'
import { useUi } from '@/stores/ui'

const ui = useUi()
const route = useRoute()
const chrome = computed(() => !route.meta.public)
const me = useMe()
// The dark style saved on the profile follows you across devices; light/dark itself is per device.
const stop = watch(
  () => me.data.value?.theme,
  (t) => {
    if (!t) return
    if (t !== 'light') ui.style = t
    stop()
  },
)
</script>

<template>
  <div class="app" :class="{ bare: !chrome }">
    <RouterView />
    <BottomNav v-if="chrome" />
    <div class="toast-wrap" aria-live="polite">
      <div v-if="ui.message" class="toast" role="status">{{ ui.message }}</div>
    </div>
  </div>
</template>

<style scoped>
.bare {
  padding-bottom: 0;
}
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
@media (min-width: 1024px) {
  .toast-wrap {
    left: calc(var(--sidebar-w) + (100vw - var(--sidebar-w)) / 2);
    bottom: 24px;
  }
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
