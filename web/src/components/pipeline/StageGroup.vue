<script setup lang="ts">
import type { ApplicationCard, Stage } from '@/api/types'
import { GROUP_LABEL } from '@/lib/stages'
import ApplicationItem from './ApplicationItem.vue'

const props = defineProps<{ stage: Stage; apps: ApplicationCard[]; total: number; limit?: number; base: string }>()
const emit = defineEmits<{ showAll: [] }>()
const shown = () => (props.limit ? props.apps.slice(0, props.limit) : props.apps)
</script>

<template>
  <section class="card group" :aria-labelledby="`group-${stage}`">
    <h2 :id="`group-${stage}`" class="card-title">
      {{ GROUP_LABEL[stage] }}<span class="count">{{ total }}</span>
    </h2>
    <ApplicationItem v-for="a in shown()" :key="a.id" :app="a" :to="`${base}/role/${a.id}`" />
    <p v-if="!apps.length" class="none">Nothing here yet.</p>
    <button v-if="total > shown().length" type="button" class="more" @click="emit('showAll')">
      Show {{ total - shown().length }} more
    </button>
  </section>
</template>

<style scoped>
.group {
  padding-bottom: 2px;
}
.none {
  font-size: 14px;
  color: var(--faint);
  padding: 12px 0 14px;
}
.more {
  width: 100%;
  height: var(--tap);
  border: 0;
  border-top: 1px solid var(--border);
  background: none;
  color: var(--accent);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
</style>
