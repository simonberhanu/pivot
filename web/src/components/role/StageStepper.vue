<script setup lang="ts">
import { computed } from 'vue'
import type { ApplicationDetail, OpenStage } from '@/api/types'
import { monoShortInstant } from '@/lib/format'
import { OPEN_STAGES, STAGE_LABEL, stageIndex } from '@/lib/stages'
import { useTimeZone } from '@/lib/useProfileTime'

const props = defineProps<{ app: ApplicationDetail }>()
const tz = useTimeZone()

const steps = computed(() => {
  const at = stageIndex(props.app.stage)
  const reached = new Map<string, string>()
  for (const e of props.app.stage_history) reached.set(e.to_stage, e.occurred_at)
  return OPEN_STAGES.map((s: OpenStage, i) => ({
    stage: s,
    label: STAGE_LABEL[s],
    date: reached.get(s) ? monoShortInstant(reached.get(s)!, tz.value) : '—',
    done: at >= 0 ? i <= at : reached.has(s),
    current: i === at,
    lineIn: i > 0 && (at >= 0 ? i <= at : reached.has(s)),
    lineOut: i < 3 && (at >= 0 ? i < at : false),
  }))
})
</script>

<template>
  <ol class="stepper" aria-label="Stage progress">
    <li v-for="(s, i) in steps" :key="s.stage" :class="`stage-${s.stage}`" :aria-current="s.current ? 'step' : undefined">
      <div class="rail">
        <span class="line" :class="{ on: s.lineIn, hidden: i === 0 }" />
        <span class="node" :class="{ done: s.done, current: s.current }" />
        <span class="line next" :class="{ on: s.lineOut, hidden: i === 3 }" />
      </div>
      <span class="label" :class="{ done: s.done }">{{ s.label }}</span>
      <span class="date mono">{{ s.date }}</span>
    </li>
  </ol>
</template>

<style scoped>
.stepper {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
li {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.rail {
  width: 100%;
  display: flex;
  align-items: center;
}
.line {
  flex: 1;
  height: 2px;
  background: var(--track);
}
.line.on {
  background: var(--s-dot);
}
.line.hidden {
  visibility: hidden;
}
.node {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--track);
}
.node.done {
  background: var(--s-dot);
  border-color: var(--s-dot);
  box-shadow: var(--s-glow);
}
.node.current {
  box-shadow:
    0 0 0 4px var(--s-on),
    var(--s-glow);
}
.label {
  margin-top: 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--faint);
}
.label.done {
  color: var(--s-tx);
}
.date {
  margin-top: 2px;
  font-size: 11px;
  color: var(--faint);
}
</style>
