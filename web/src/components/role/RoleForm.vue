<script setup lang="ts">
/* Add / edit a role. Emits the cleaned payload; the parent decides create vs update. */
import { reactive } from 'vue'
import type { ApplicationCreate, ApplicationDetail, JobDraft, OpenStage } from '@/api/types'
import { EMPLOYMENT_LABEL, OPEN_STAGES, STAGE_LABEL, WORK_MODE_LABEL } from '@/lib/stages'

const props = defineProps<{ initial?: ApplicationDetail; draft?: JobDraft; busy: boolean; submitLabel: string; showStage?: boolean }>()
const emit = defineEmits<{ submit: [body: ApplicationCreate] }>()

const a = props.initial ?? props.draft
const form = reactive({
  title: a?.title ?? '',
  company_name: props.initial?.company.name ?? props.draft?.company_name ?? '',
  stage: 'saved' as OpenStage,
  location: a?.location ?? '',
  work_mode: (a?.work_mode ?? '') as ApplicationCreate['work_mode'] | '',
  employment_type: (a?.employment_type ?? 'full_time') as ApplicationCreate['employment_type'] | '',
  pay_min: a?.pay_min?.toString() ?? '',
  pay_max: a?.pay_max?.toString() ?? '',
  job_url: a?.job_url ?? '',
  description_md: a?.description_md ?? '',
})

const num = (v: string) => (v.trim() ? Math.round(Number(v.replace(/[^0-9.]/g, ''))) : null)

/** Fill in the fields we have a value for; leave the rest as they are. */
function fill(d: Partial<JobDraft>) {
  for (const [k, v] of Object.entries(d)) if (v != null && k in form) Object.assign(form, { [k]: String(v) })
}
defineExpose({ fill })

function submit() {
  emit('submit', {
    title: form.title.trim(),
    company_name: form.company_name.trim(),
    stage: form.stage,
    location: form.location.trim() || null,
    work_mode: form.work_mode || null,
    employment_type: form.employment_type || null,
    pay_min: num(form.pay_min),
    pay_max: num(form.pay_max),
    job_url: form.job_url.trim() || null,
    description_md: form.description_md.trim() || null,
  })
}
</script>

<template>
  <form id="role-form" class="form" @submit.prevent="submit">
    <label class="field"><span>Role</span><input v-model="form.title" class="input" required maxlength="200" placeholder="Senior Product Designer" /></label>
    <label class="field"><span>Company</span><input v-model="form.company_name" class="input" required maxlength="200" placeholder="Company name" /></label>
    <label v-if="showStage" class="field">
      <span>Stage</span>
      <select v-model="form.stage" class="input">
        <option v-for="s in OPEN_STAGES" :key="s" :value="s">{{ STAGE_LABEL[s] }}</option>
      </select>
    </label>
    <div class="form-grid">
      <label class="field"><span>Location</span><input v-model="form.location" class="input" maxlength="200" /></label>
      <label class="field">
        <span>Work mode</span>
        <select v-model="form.work_mode" class="input">
          <option value="">—</option>
          <option v-for="(label, id) in WORK_MODE_LABEL" :key="id" :value="id">{{ label }}</option>
        </select>
      </label>
      <label class="field"><span>Pay from</span><input v-model="form.pay_min" class="input mono" inputmode="numeric" placeholder="150000" /></label>
      <label class="field"><span>Pay to</span><input v-model="form.pay_max" class="input mono" inputmode="numeric" placeholder="180000" /></label>
      <label class="field full">
        <span>Type</span>
        <select v-model="form.employment_type" class="input">
          <option value="">—</option>
          <option v-for="(label, id) in EMPLOYMENT_LABEL" :key="id" :value="id">{{ label }}</option>
        </select>
      </label>
    </div>
    <label class="field"><span>Job posting link</span><input v-model="form.job_url" class="input" type="url" placeholder="https://" /></label>
    <label class="field"><span>Job description</span><textarea v-model="form.description_md" class="input" rows="5" placeholder="Paste the description (## headings and - bullets work)" /></label>
    <button type="submit" class="btn btn-primary" :disabled="busy">{{ submitLabel }}</button>
  </form>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
