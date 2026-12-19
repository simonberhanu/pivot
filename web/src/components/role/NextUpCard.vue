<script setup lang="ts">
import { Plus } from 'lucide-vue-next'
import type { ApplicationDetail } from '@/api/types'
import { monoDateTime } from '@/lib/format'
import { useTimeZone } from '@/lib/useProfileTime'

defineProps<{ app: ApplicationDetail; prepDone: number; prepTotal: number }>()
const emit = defineEmits<{ schedule: []; complete: [id: string]; prep: [] }>()
const tz = useTimeZone()
const KIND = { phone: 'Phone call', video: 'Video call', onsite: 'On-site', take_home: 'Take-home', panel: 'Panel' }
</script>

<template>
  <div v-if="app.next_interview" class="next stage-interview">
    <div class="meta when">
      NEXT<template v-if="app.next_interview.starts_at"> · {{ monoDateTime(app.next_interview.starts_at, tz) }}</template>
    </div>
    <div class="title">{{ app.next_interview.title }}</div>
    <div class="detail">
      Round {{ app.next_interview.round }} · {{ KIND[app.next_interview.kind] }}
      <template v-if="app.next_interview.duration_min"> · {{ app.next_interview.duration_min }}m</template>
      <template v-if="app.next_interview.location"> · {{ app.next_interview.location }}</template>
    </div>
    <div class="actions">
      <button type="button" class="btn" @click="emit('complete', app.next_interview.id)">Mark done</button>
      <button type="button" class="btn" @click="emit('prep')">
        Prep list<span class="mono n">{{ prepDone }}/{{ prepTotal }}</span>
      </button>
    </div>
  </div>
  <button v-else-if="app.stage !== 'closed'" type="button" class="btn btn-dashed wide" @click="emit('schedule')">
    <Plus :size="16" aria-hidden="true" />Schedule an interview
  </button>
</template>

<style scoped>
.next {
  padding: 14px;
  border-radius: 14px;
  background: var(--s-bg);
  border: 1px solid var(--s-bd);
  box-shadow: var(--s-glow);
}
.when {
  color: var(--s-tx);
  font-weight: 600;
  letter-spacing: 0.03em;
}
.title {
  margin-top: 6px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
}
.detail {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--muted);
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}
.actions .btn {
  flex: 1;
}
.n {
  font-size: 12px;
  color: var(--s-tx);
}
.wide {
  width: 100%;
}
</style>
