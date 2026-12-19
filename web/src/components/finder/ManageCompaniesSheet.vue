<script setup lang="ts">
import { reactive } from 'vue'
import { useCompanies, useFinderMutations } from '@/api/queries'
import type { CompanyCreate } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'

const emit = defineEmits<{ close: [] }>()
const companies = useCompanies()
const f = useFinderMutations()
const form = reactive({ name: '', provider: 'greenhouse' as NonNullable<CompanyCreate['ats_provider']>, slug: '' })

const PROVIDERS = [
  { id: 'greenhouse', label: 'Greenhouse', hint: 'boards.greenhouse.io/<slug>' },
  { id: 'lever', label: 'Lever', hint: 'jobs.lever.co/<slug>' },
  { id: 'ashby', label: 'Ashby', hint: 'jobs.ashbyhq.com/<slug>' },
] as const

async function add() {
  if (!form.name.trim() || !form.slug.trim()) return
  try {
    await f.createCompany.mutateAsync({ name: form.name.trim(), ats_provider: form.provider, ats_slug: form.slug.trim(), followed: true })
    form.name = ''
    form.slug = ''
    await f.refresh.mutateAsync()
  } catch {
    /* toast shown */
  }
}
</script>

<template>
  <BottomSheet label="Companies you follow" tall @close="emit('close')">
    <p class="intro muted">
      Follow a company that hires through Greenhouse, Lever or Ashby and Pivot lists its open roles here. The board
      name is the last part of its jobs page address.
    </p>
    <form class="add" @submit.prevent="add">
      <label class="field"><span>Company</span><input v-model="form.name" class="input" required maxlength="200" /></label>
      <div class="form-grid">
        <label class="field">
          <span>Job board</span>
          <select v-model="form.provider" class="input">
            <option v-for="p in PROVIDERS" :key="p.id" :value="p.id">{{ p.label }}</option>
          </select>
        </label>
        <label class="field">
          <span>Board name</span>
          <input v-model="form.slug" class="input mono" required pattern="[A-Za-z0-9._\-]+" maxlength="120" />
        </label>
      </div>
      <p class="faint hint mono">{{ PROVIDERS.find((p) => p.id === form.provider)?.hint }}</p>
      <button type="submit" class="btn btn-primary" :disabled="f.createCompany.isPending.value || f.refresh.isPending.value">
        Follow and fetch roles
      </button>
    </form>

    <ul class="list">
      <li v-for="c in companies.data.value ?? []" :key="c.id" class="row">
        <div class="who">
          <div class="name">{{ c.name }}</div>
          <div class="meta faint">{{ c.ats_provider ? `${c.ats_provider.toUpperCase()} · ${c.ats_slug}` : 'NO JOB BOARD' }}</div>
        </div>
        <label class="toggle">
          <input type="checkbox" class="check" :checked="c.followed" @change="f.updateCompany.mutate({ id: c.id, followed: ($event.target as HTMLInputElement).checked })" />
          Follow
        </label>
      </li>
    </ul>
  </BottomSheet>
</template>

<style scoped>
.intro {
  font-size: 14px;
  line-height: 1.5;
}
.add {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--border);
}
.hint {
  font-size: 12px;
}
.list {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  border-bottom: 1px solid var(--border);
}
.who {
  flex: 1;
}
.name {
  font-size: 15px;
  font-weight: 600;
}
.meta {
  font-size: 11px;
}
.toggle {
  min-height: var(--tap);
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
</style>
