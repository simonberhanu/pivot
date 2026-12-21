<script setup lang="ts">
/* Reload everything on screen from the server (there's no browser reload button in an installed PWA). */
import { useIsFetching, useQueryClient } from '@tanstack/vue-query'
import { RefreshCw } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'

const qc = useQueryClient()
const ui = useUi()
const fetching = useIsFetching()
const clicked = ref(false)
const busy = computed(() => clicked.value || fetching.value > 0)

async function refresh() {
  if (clicked.value) return
  clicked.value = true
  try {
    await qc.refetchQueries({ type: 'active' }, { throwOnError: true })
    ui.toast('Up to date')
  } catch {
    ui.toast("Couldn't refresh. Check your connection.")
  } finally {
    clicked.value = false
  }
}
</script>

<template>
  <button type="button" class="icon-btn" :aria-label="busy ? 'Refreshing' : 'Refresh'" :aria-busy="busy" @click="refresh">
    <RefreshCw :size="21" :stroke-width="1.8" :class="{ spin: busy }" aria-hidden="true" />
  </button>
</template>

<style scoped>
.spin {
  animation: spin 0.9s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
