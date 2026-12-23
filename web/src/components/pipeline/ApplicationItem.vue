<script setup lang="ts">
import { Bell, Building2, Phone, Video } from 'lucide-vue-next'
import { computed } from 'vue'
import type { ApplicationCard } from '@/api/types'
import StageProgress from '@/components/ui/StageProgress.vue'
import { formatPay, monoDate, monoDateTime, monoShortDate } from '@/lib/format'
import { CLOSE_REASONS, WORK_MODE_LABEL } from '@/lib/stages'
import { useTimeZone } from '@/lib/useProfileTime'

const props = defineProps<{ app: ApplicationCard; to: string }>()
const tz = useTimeZone()

const where = computed(() => {
  const a = props.app
  const mode = a.work_mode ? WORK_MODE_LABEL[a.work_mode] : null
  if (a.location && mode && mode !== 'Remote') return `${a.location} (${mode})`
  return a.location ?? mode
})

const badge = computed(() => {
  const a = props.app
  switch (a.stage) {
    case 'interview':
      return a.next_interview ? `Round ${a.next_interview.round}` : 'Interview'
    case 'offer':
      return 'Offer'
    case 'applied':
      return `Applied ${a.days_in_stage}D`
    case 'saved':
      return `Saved ${a.days_in_stage}D`
    default:
      return CLOSE_REASONS.find((r) => r.id === a.close_reason)?.label ?? 'Closed'
  }
})

const pay = computed(() => formatPay(props.app.offer?.base_salary ?? props.app.pay_min, props.app.offer?.base_salary ?? props.app.pay_max, props.app.currency))
const interviewIcon = computed(() => (props.app.next_interview?.kind === 'phone' ? Phone : props.app.next_interview?.kind === 'onsite' ? Building2 : Video))
</script>

<template>
  <div class="item">
    <div class="row">
      <RouterLink :to="to" class="main">
        <div class="role">{{ app.title }}</div>
        <div class="sub">
          {{ app.company.name }}
          <template v-if="app.stage === 'offer' && pay"> · <span class="mono">{{ pay }}</span></template>
          <template v-if="where"> · {{ where }}</template>
        </div>
      </RouterLink>
      <div class="side">
        <span class="badge" :class="`stage-${app.stage}`">{{ badge }}</span>
        <StageProgress :stage="app.stage" />
      </div>
    </div>

    <div v-if="app.stage === 'interview'" class="meta-row">
      <template v-if="app.next_interview">
        <span v-if="app.next_interview.starts_at" class="meta strong">{{ monoDateTime(app.next_interview.starts_at, tz) }}</span>
        <span class="with-icon">
          <component :is="interviewIcon" :size="14" aria-hidden="true" />
          {{ app.next_interview.title }}<template v-if="app.next_interview.duration_min"> · {{ app.next_interview.duration_min }}m</template>
        </span>
      </template>
      <span v-else>No interview scheduled</span>
    </div>

    <div v-else-if="app.stage === 'offer'" class="offer-row">
      <RouterLink :to="to" class="btn btn-primary">Review offer</RouterLink>
      <span v-if="app.offer?.respond_by" class="meta faint">RESPOND BY {{ monoShortDate(app.offer.respond_by) }}</span>
    </div>

    <div v-else-if="app.stage === 'applied'" class="meta-row">
      <span class="with-icon"><Bell :size="14" aria-hidden="true" />Follow up</span>
      <span class="meta strong">{{ app.follow_up_on ? monoDate(app.follow_up_on) : '—' }}</span>
    </div>

    <div v-else-if="app.stage === 'saved'" class="meta-row">
      <span v-if="formatPay(app.pay_min, app.pay_max, app.currency)" class="meta strong">{{ formatPay(app.pay_min, app.pay_max, app.currency) }}</span>
      <span>{{ app.source === 'finder' ? 'From Finder' : app.source === 'linkedin' ? 'From LinkedIn' : app.source === 'himalayas' ? 'From Himalayas' : app.source === 'import' ? 'Imported from link' : 'Not applied yet' }}</span>
    </div>
  </div>
</template>

<style scoped>
.item {
  padding: 12px 0;
}
.item + .item {
  border-top: 1px solid var(--border);
}
.row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.main {
  flex: 1;
  min-width: 0;
}
.role {
  font-size: 17px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
}
.sub {
  margin-top: 3px;
  font-size: 14px;
  line-height: 1.4;
  color: var(--muted);
}
.sub .mono {
  font-size: 13px;
}
.side {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
}
.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 8px;
  row-gap: 2px;
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--faint);
}
.strong {
  color: var(--text);
}
.with-icon {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.offer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
}
</style>
