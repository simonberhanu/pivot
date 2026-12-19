<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import type { Task, TaskCreate, TaskKind } from '@/api/types'
import { dueLabel } from '@/lib/format'
import { TASK_KIND } from '@/lib/stages'

defineProps<{ tasks: Task[]; today: string; busy: boolean }>()
const emit = defineEmits<{ add: [body: Omit<TaskCreate, 'application_id'>]; toggle: [id: string, done: boolean]; remove: [id: string] }>()

const KINDS: TaskKind[] = ['prep', 'follow_up', 'deadline', 'other']
const open = ref(false)
const form = reactive({ title: '', kind: 'prep' as TaskKind, due_on: '', due_time: '' })

function submit() {
  if (!form.title.trim()) return
  emit('add', { title: form.title.trim(), kind: form.kind, due_on: form.due_on || null, due_time: form.due_time || null })
  Object.assign(form, { title: '', kind: 'prep', due_on: '', due_time: '' })
  open.value = false
}
</script>

<template>
  <div class="reminders">
    <p v-if="!tasks.length && !open" class="empty">No prep or follow-ups for this role yet.</p>
    <div v-for="t in tasks" :key="t.id" class="task">
      <label class="tick">
        <input type="checkbox" class="check" :checked="!!t.completed_at" @change="emit('toggle', t.id, ($event.target as HTMLInputElement).checked)" />
        <span class="text">
          <span class="title" :class="{ done: !!t.completed_at }">{{ t.title }}</span>
          <span class="meta faint">{{ dueLabel(t.due_on, t.due_time, today) }}</span>
        </span>
      </label>
      <span class="tag" :class="TASK_KIND[t.kind].scope">{{ TASK_KIND[t.kind].tag }}</span>
      <button type="button" class="icon-btn" :aria-label="`Delete ${t.title}`" @click="emit('remove', t.id)"><Trash2 :size="16" /></button>
    </div>
    <form v-if="open" class="form" @submit.prevent="submit">
      <label class="field"><span>What needs doing?</span><input v-model="form.title" class="input" required maxlength="300" /></label>
      <div class="form-grid">
        <label class="field">
          <span>Type</span>
          <select v-model="form.kind" class="input">
            <option v-for="k in KINDS" :key="k" :value="k">{{ TASK_KIND[k].tag }}</option>
          </select>
        </label>
        <label class="field"><span>Due</span><input v-model="form.due_on" class="input" type="date" /></label>
        <label class="field"><span>Time (optional)</span><input v-model="form.due_time" class="input" type="time" /></label>
      </div>
      <div class="row">
        <button type="button" class="btn" @click="open = false">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="busy">Add reminder</button>
      </div>
    </form>
    <button v-else type="button" class="btn btn-dashed" @click="open = true">Add reminder</button>
  </div>
</template>

<style scoped>
.reminders {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.task {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 0;
}
.task + .task {
  border-top: 1px solid var(--border);
}
.tick {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 12px;
  cursor: pointer;
}
.text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.title {
  font-size: 15px;
  line-height: 1.35;
}
.title.done {
  text-decoration: line-through;
  color: var(--faint);
}
.tag {
  margin-top: 2px;
}
.icon-btn {
  color: var(--faint);
  margin-top: -10px;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  margin: 6px 0;
  border-radius: 12px;
  border: 1px solid var(--border);
}
.row {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.btn-dashed {
  margin-top: 6px;
}
</style>
