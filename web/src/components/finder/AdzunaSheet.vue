<script setup lang="ts">
import { ref } from 'vue'
import { ApiError } from '@/api/client'
import { useJobMutations } from '@/api/jobs'
import type { JobConnection } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { COUNTRIES } from '@/lib/countries'

const props = defineProps<{ connection: JobConnection }>()
const emit = defineEmits<{ close: [] }>()
const { connect, disconnect } = useJobMutations()
const appId = ref('')
const appKey = ref('')
const country = ref(props.connection.country)
const error = ref('')

async function submit() {
  error.value = ''
  try {
    await connect.mutateAsync({ app_id: appId.value.trim() || undefined, app_key: appKey.value.trim() || undefined, country: country.value })
    emit('close')
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "Couldn't connect"
  }
}

async function remove() {
  try {
    await disconnect.mutateAsync()
    emit('close')
  } catch {
    /* toast shown */
  }
}
</script>

<template>
  <BottomSheet :label="connection.connected ? 'Job search settings' : 'Connect job search'" tall @close="emit('close')">
    <ol v-if="!connection.connected" class="steps muted">
      <li><a href="https://developer.adzuna.com/signup" target="_blank" rel="noopener noreferrer">Create a free Adzuna developer account</a>.</li>
      <li>Open your Adzuna dashboard and find your Application ID and Application Key.</li>
      <li>Enter both here. Pivot checks them with one search.</li>
    </ol>
    <p v-else class="muted steps">Adzuna is connected. Leave the ID and key empty to keep the ones you have.</p>
    <form class="form" @submit.prevent="submit">
      <label class="field"><span>Application ID</span><input v-model="appId" class="input mono" :required="!connection.connected" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" /></label>
      <label class="field"><span>Application Key</span><input v-model="appKey" class="input mono" type="password" :required="!connection.connected" autocomplete="off" maxlength="100" /></label>
      <label class="field">
        <span>Search jobs in</span>
        <select v-model="country" class="input"><option v-for="(name, id) in COUNTRIES" :key="id" :value="id">{{ name }}</option></select>
      </label>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary" :disabled="connect.isPending.value">
        {{ connect.isPending.value ? 'Checking…' : connection.connected ? 'Save' : 'Connect' }}
      </button>
      <button v-if="connection.connected" type="button" class="btn" :disabled="disconnect.isPending.value" @click="remove">Disconnect Adzuna</button>
    </form>
  </BottomSheet>
</template>

<style scoped>
.steps {
  font-size: 14px;
  line-height: 1.6;
  margin: 0 0 16px;
}
ol.steps {
  padding-left: 20px;
}
.steps a {
  color: var(--accent);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
