<script setup lang="ts">
import type { Offer } from '@/api/types'
import { formatPay, monoDate } from '@/lib/format'

defineProps<{ offer: Offer }>()
const emit = defineEmits<{ edit: [] }>()
</script>

<template>
  <div class="offer stage-offer">
    <div class="top">
      <span class="badge">{{ offer.status }}</span>
      <button type="button" class="btn btn-ghost" @click="emit('edit')">Edit offer</button>
    </div>
    <dl>
      <div><dt>Base</dt><dd class="mono">{{ formatPay(offer.base_salary, offer.base_salary, offer.currency) || '—' }}</dd></div>
      <div><dt>Bonus</dt><dd>{{ offer.bonus || '—' }}</dd></div>
      <div><dt>Equity</dt><dd>{{ offer.equity || '—' }}</dd></div>
      <div><dt>Respond by</dt><dd class="mono">{{ offer.respond_by ? monoDate(offer.respond_by) : '—' }}</dd></div>
      <div><dt>Start date</dt><dd class="mono">{{ offer.start_date ? monoDate(offer.start_date) : '—' }}</dd></div>
    </dl>
  </div>
</template>

<style scoped>
.offer {
  padding: 12px 14px 14px;
  border-radius: 14px;
  background: var(--s-bg);
  border: 1px solid var(--s-bd);
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
dl {
  margin: 6px 0 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}
dt {
  font-size: 12px;
  color: var(--faint);
}
dd {
  margin: 2px 0 0;
  font-size: 14px;
  font-weight: 500;
}
dd.mono {
  font-size: 13px;
}
</style>
