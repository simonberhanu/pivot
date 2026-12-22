<script setup lang="ts">
import { Bookmark, X } from 'lucide-vue-next'
import { computed } from 'vue'
import type { Lead } from '@/api/types'
import { daysBetween, formatPay, zoned } from '@/lib/format'

const props = defineProps<{
  lead: Lead
  today: string
  tz: string
  /** A search result: once saved, the button opens the role; there is nothing to hide. */
  external?: boolean
  estimated?: boolean
  busy?: boolean
}>()
const emit = defineEmits<{ save: []; unsave: []; dismiss: []; open: [] }>()
const saved = computed(() => props.lead.status === 'saved')
const age = computed(() => {
  if (!props.lead.posted_at) return ''
  const d = daysBetween(zoned(props.lead.posted_at, props.tz).date, props.today)
  return d <= 0 ? 'TODAY' : `${d}D AGO`
})
</script>

<template>
  <li class="lead">
    <span class="mono-logo" aria-hidden="true">{{ lead.company.name.slice(0, 1) }}</span>
    <div class="body">
      <a v-if="lead.url" :href="lead.url" target="_blank" rel="noopener noreferrer" class="title">{{ lead.title }}</a>
      <span v-else class="title">{{ lead.title }}</span>
      <div class="where">{{ [lead.company.name, lead.location].filter(Boolean).join(' · ') }}</div>
      <div class="meta-row mono">
        <span v-if="formatPay(lead.pay_min, lead.pay_max, lead.currency ?? 'USD')" class="pay">
          {{ formatPay(lead.pay_min, lead.pay_max, lead.currency ?? 'USD') }}
          <span v-if="estimated" class="est">EST.</span>
        </span>
        <span class="age">{{ age }}</span>
        <span v-if="lead.is_new" class="flag new">NEW</span>
        <span v-if="saved" class="flag">IN SAVED</span>
      </div>
    </div>
    <div class="actions">
      <button
        type="button"
        class="icon-btn"
        :class="{ on: saved }"
        :aria-pressed="external ? undefined : saved"
        :aria-label="!saved ? `Save: ${lead.title}` : external ? `Open saved role: ${lead.title}` : `Remove from Saved: ${lead.title}`"
        :disabled="busy"
        @click="!saved ? emit('save') : external ? emit('open') : emit('unsave')"
      >
        <Bookmark :size="20" :fill="saved ? 'currentColor' : 'none'" />
      </button>
      <button v-if="!saved && !external" type="button" class="icon-btn dim" :aria-label="`Hide ${lead.title}`" @click="emit('dismiss')">
        <X :size="18" />
      </button>
    </div>
  </li>
</template>

<style scoped>
.lead {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 6px 14px 14px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--card-glow);
}
.mono-logo {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 700;
  color: var(--muted);
}
.body {
  flex: 1;
  min-width: 0;
}
.title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
}
.where {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--muted);
}
.meta-row {
  margin-top: 6px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.pay {
  font-size: 12px;
  font-weight: 500;
}
.est {
  color: var(--faint);
}
.age {
  font-size: 11px;
  color: var(--faint);
}
.flag {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--surface-2);
  color: var(--muted);
}
.flag.new {
  color: var(--accent);
  background: var(--dl-bg);
}
.actions {
  display: flex;
  flex-direction: column;
}
.icon-btn {
  color: var(--muted);
}
.icon-btn.on {
  color: var(--accent);
  filter: var(--logo-glow);
}
.dim {
  color: var(--faint);
}
</style>
