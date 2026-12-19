<script setup lang="ts">
import { Pin, Plus, Trash2 } from 'lucide-vue-next'
import { ref } from 'vue'
import type { Note } from '@/api/types'
import { monoDateTime } from '@/lib/format'
import { useTimeZone } from '@/lib/useProfileTime'

defineProps<{ notes: Note[]; busy: boolean }>()
const emit = defineEmits<{ add: [body: string]; pin: [id: string, pinned: boolean]; remove: [id: string] }>()
const draft = ref('')
const tz = useTimeZone()

function submit() {
  const body = draft.value.trim()
  if (!body) return
  emit('add', body)
  draft.value = ''
}
</script>

<template>
  <div class="notes">
    <form class="add" @submit.prevent="submit">
      <label class="grow">
        <span class="visually-hidden">Add a note</span>
        <input v-model="draft" class="input" type="text" placeholder="Add a note…" maxlength="2000" />
      </label>
      <button type="submit" class="icon-btn add-btn" aria-label="Save note" :disabled="busy || !draft.trim()">
        <span class="add-btn-inner"><Plus :size="18" /></span>
      </button>
    </form>
    <p v-if="!notes.length" class="empty">No notes yet. Jot down names, questions and impressions.</p>
    <article v-for="n in notes" :key="n.id" class="note">
      <p>{{ n.body_md }}</p>
      <div class="foot">
        <span class="meta">
          <span v-if="n.pinned" class="pinned">PINNED</span>{{ monoDateTime(n.created_at, tz) }}
        </span>
        <span class="tools">
          <button type="button" class="icon-btn" :aria-label="n.pinned ? 'Unpin note' : 'Pin note'" @click="emit('pin', n.id, !n.pinned)">
            <Pin :size="16" :fill="n.pinned ? 'currentColor' : 'none'" />
          </button>
          <button type="button" class="icon-btn" aria-label="Delete note" @click="emit('remove', n.id)">
            <Trash2 :size="16" />
          </button>
        </span>
      </div>
    </article>
  </div>
</template>

<style scoped>
.notes {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.add {
  display: flex;
  gap: 8px;
}
.grow {
  flex: 1;
  display: flex;
}
.note {
  padding: 14px 6px 4px 14px;
  border-radius: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.note p {
  font-size: 14px;
  line-height: 1.5;
  padding-right: 8px;
  white-space: pre-wrap;
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.meta {
  font-size: 11px;
  color: var(--faint);
  display: flex;
  gap: 10px;
}
.pinned {
  color: var(--accent);
}
.tools {
  display: flex;
  color: var(--faint);
}
.tools .icon-btn {
  color: var(--faint);
}
</style>
