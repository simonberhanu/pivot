<script setup lang="ts">
import { reactive } from 'vue'
import type { Offer, OfferUpsert } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'

const props = defineProps<{ offer: Offer | null; busy: boolean }>()
const emit = defineEmits<{ close: []; save: [body: OfferUpsert] }>()
const o = props.offer
const form = reactive({
  base_salary: o?.base_salary?.toString() ?? '',
  bonus: o?.bonus ?? '',
  equity: o?.equity ?? '',
  respond_by: o?.respond_by ?? '',
  start_date: o?.start_date ?? '',
  status: o?.status ?? ('pending' as OfferUpsert['status']),
  notes: o?.notes ?? '',
})

function submit() {
  emit('save', {
    base_salary: form.base_salary ? Math.round(Number(form.base_salary.replace(/[^0-9.]/g, ''))) : null,
    bonus: form.bonus || null,
    equity: form.equity || null,
    respond_by: form.respond_by || null,
    start_date: form.start_date || null,
    status: form.status,
    notes: form.notes || null,
  })
}
</script>

<template>
  <BottomSheet label="Offer details" @close="emit('close')">
    <form class="form" @submit.prevent="submit">
      <div class="form-grid">
        <label class="field"><span>Base salary</span><input v-model="form.base_salary" class="input mono" inputmode="numeric" /></label>
        <label class="field">
          <span>Status</span>
          <select v-model="form.status" class="input">
            <option value="pending">Pending</option>
            <option value="negotiating">Negotiating</option>
            <option value="accepted">Accepted</option>
            <option value="declined">Declined</option>
          </select>
        </label>
        <label class="field"><span>Bonus</span><input v-model="form.bonus" class="input" /></label>
        <label class="field"><span>Equity</span><input v-model="form.equity" class="input" /></label>
        <label class="field"><span>Respond by</span><input v-model="form.respond_by" class="input" type="date" /></label>
        <label class="field"><span>Start date</span><input v-model="form.start_date" class="input" type="date" /></label>
      </div>
      <label class="field"><span>Notes</span><textarea v-model="form.notes" class="input" rows="3" /></label>
      <p class="faint hint">A respond-by date adds a Deadline to your Planner.</p>
      <button type="submit" class="btn btn-primary" :disabled="busy">Save offer</button>
    </form>
  </BottomSheet>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.hint {
  font-size: 12.5px;
}
</style>
