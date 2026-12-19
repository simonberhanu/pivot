<script setup lang="ts">
import { refDebounced } from '@/lib/debounce'
import { onMounted, ref } from 'vue'
import { useSearch } from '@/api/queries'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { STAGE_LABEL } from '@/lib/stages'

const emit = defineEmits<{ close: []; open: [id: string] }>()
const text = ref('')
const debounced = refDebounced(text, 200)
const q = useSearch(debounced)
const input = ref<HTMLInputElement>()
onMounted(() => input.value?.focus())
</script>

<template>
  <BottomSheet label="Search" tall @close="emit('close')">
    <label>
      <span class="visually-hidden">Search roles, companies and contacts</span>
      <input ref="input" v-model="text" class="input" type="search" placeholder="Roles, companies, contacts" />
    </label>
    <div v-if="q.data.value && debounced.trim()" class="results">
      <p v-if="!q.data.value.applications.length && !q.data.value.contacts.length" class="empty">No matches.</p>
      <button v-for="a in q.data.value.applications" :key="a.id" type="button" class="hit" @click="emit('open', a.id)">
        <span class="main">
          <span class="t">{{ a.title }}</span>
          <span class="s">{{ a.company.name }}</span>
        </span>
        <span class="badge" :class="`stage-${a.stage}`">{{ STAGE_LABEL[a.stage] }}</span>
      </button>
      <h3 v-if="q.data.value.contacts.length" class="h">Contacts</h3>
      <div v-for="c in q.data.value.contacts" :key="c.id" class="hit static">
        <span class="main">
          <span class="t">{{ c.name }}</span>
          <span class="s">{{ [c.title, c.email].filter(Boolean).join(' · ') }}</span>
        </span>
      </div>
    </div>
  </BottomSheet>
</template>

<style scoped>
.results {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
}
.hit {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 0;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: none;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.hit.static {
  cursor: default;
}
.main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.t {
  font-size: 15px;
  font-weight: 600;
}
.s {
  font-size: 13px;
  color: var(--muted);
}
.h {
  margin-top: 16px;
  font-size: 13px;
  color: var(--muted);
  font-weight: 500;
}
</style>
