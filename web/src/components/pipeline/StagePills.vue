<script setup lang="ts">
import type { OpenStage, Pipeline } from '@/api/types'
import { OPEN_STAGES, STAGE_LABEL } from '@/lib/stages'
import { useUi } from '@/stores/ui'

defineProps<{ counts: Pipeline['counts'] | undefined }>()
const ui = useUi()
const stages: OpenStage[] = OPEN_STAGES
</script>

<template>
  <div class="pills" role="group" aria-label="Filter by stage">
    <button
      v-for="s in stages"
      :key="s"
      type="button"
      class="pill"
      :class="`stage-${s}`"
      :aria-pressed="ui.stageFilter === s"
      @click="ui.toggleStage(s)"
    >
      <span>
        {{ STAGE_LABEL[s] }}<span class="mono n">{{ counts?.[s] ?? '–' }}</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.pills {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 10px 20px;
  border-bottom: 1px solid var(--border);
}
.pills::-webkit-scrollbar {
  display: none;
}
.pill {
  flex: none;
  height: var(--tap);
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  display: flex;
  align-items: center;
}
.pill > span {
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 500;
  color: var(--s-tx);
  background: var(--s-bg);
  border: 1px solid var(--s-bd);
}
.pill[aria-pressed='true'] > span {
  background: var(--s-on);
  box-shadow:
    inset 0 0 0 1px var(--s-dot),
    var(--s-glow);
}
.n {
  font-size: 12px;
  font-weight: 600;
}
</style>
