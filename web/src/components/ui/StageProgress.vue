<script setup lang="ts">
import { computed } from 'vue'
import type { Stage } from '@/api/types'
import { stageIndex } from '@/lib/stages'

const props = defineProps<{ stage: Stage }>()
const at = computed(() => stageIndex(props.stage))
</script>

<template>
  <span class="track" :class="`stage-${stage}`" aria-hidden="true">
    <template v-for="i in 4" :key="i">
      <span v-if="i > 1" class="line" :class="{ on: i - 1 <= at }" />
      <span class="dot" :class="{ on: i - 1 <= at }" />
    </template>
  </span>
</template>

<style scoped>
.track {
  display: inline-flex;
  align-items: center;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1.5px solid var(--track);
}
.dot.on {
  background: var(--s-dot);
  border-color: var(--s-dot);
  box-shadow: var(--s-glow);
}
.line {
  width: 12px;
  height: 2px;
  background: var(--track);
}
.line.on {
  background: var(--s-dot);
}
</style>
