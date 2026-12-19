<script setup lang="ts">
import { reactive } from 'vue'
import type { InterviewCreate } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { zonedToIso } from '@/lib/format'
import { useTimeZone } from '@/lib/useProfileTime'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ close: []; save: [body: InterviewCreate] }>()
const tz = useTimeZone()
const form = reactive({ title: '', kind: 'video' as InterviewCreate['kind'], date: '', time: '', duration: '45', location: '' })

function submit() {
  const starts = form.date ? zonedToIso(form.date, form.time || '09:00', tz.value) : null
  emit('save', {
    title: form.title.trim(),
    kind: form.kind,
    starts_at: starts,
    duration_min: form.duration ? Number(form.duration) : null,
    location: form.location.trim() || null,
  })
}
</script>

<template>
  <BottomSheet label="Schedule an interview" @close="emit('close')">
    <form class="form" @submit.prevent="submit">
      <label class="field"><span>Round</span><input v-model="form.title" class="input" required maxlength="200" placeholder="Portfolio review" /></label>
      <div class="form-grid">
        <label class="field">
          <span>Format</span>
          <select v-model="form.kind" class="input">
            <option value="video">Video call</option>
            <option value="phone">Phone call</option>
            <option value="onsite">On-site</option>
            <option value="panel">Panel</option>
            <option value="take_home">Take-home</option>
          </select>
        </label>
        <label class="field"><span>Length (min)</span><input v-model="form.duration" class="input mono" inputmode="numeric" /></label>
        <label class="field"><span>Date</span><input v-model="form.date" class="input" type="date" /></label>
        <label class="field"><span>Time</span><input v-model="form.time" class="input" type="time" /></label>
      </div>
      <label class="field"><span>Where / link</span><input v-model="form.location" class="input" maxlength="300" /></label>
      <p class="faint hint">Times are in {{ tz }} (change it in Profile). Scheduling moves a Saved or Applied role to Interview.</p>
      <button type="submit" class="btn btn-primary" :disabled="busy">Add interview</button>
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
  line-height: 1.4;
}
</style>
