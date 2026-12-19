<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import { useToggleTask } from '@/api/queries'
import type { Task } from '@/api/types'
import { dueLabel } from '@/lib/format'
import { TASK_KIND } from '@/lib/stages'

defineProps<{ tasks: Task[]; today: string }>()
const toggle = useToggleTask()
</script>

<template>
  <section class="card upcoming" aria-labelledby="upcoming-title">
    <div class="head">
      <h2 id="upcoming-title" class="card-title">Upcoming</h2>
      <RouterLink to="/planner" class="link">Planner<ChevronRight :size="16" aria-hidden="true" /></RouterLink>
    </div>
    <p v-if="!tasks.length" class="empty-line">Nothing due in the next two weeks.</p>
    <label v-for="t in tasks" :key="t.id" class="task">
      <input
        type="checkbox"
        class="check"
        :checked="!!t.completed_at"
        @change="toggle.mutate({ id: t.id, done: ($event.target as HTMLInputElement).checked })"
      />
      <span class="text">
        <span class="title" :class="{ done: !!t.completed_at }">{{ t.title }}</span>
        <span class="meta faint">
          <template v-if="t.application">{{ t.application.company_name.toUpperCase() }} · </template>{{ dueLabel(t.due_on, t.due_time, today) }}
        </span>
      </span>
      <span class="tag" :class="TASK_KIND[t.kind].scope">{{ TASK_KIND[t.kind].tag }}</span>
    </label>
  </section>
</template>

<style scoped>
.upcoming {
  padding-top: 4px;
  padding-bottom: 6px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.link {
  min-height: var(--tap);
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--accent);
  font-size: 14px;
  font-weight: 500;
}
.task {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 0;
  cursor: pointer;
}
.task + .task {
  border-top: 1px solid var(--border);
}
.text {
  flex: 1;
  min-width: 0;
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
.empty-line {
  font-size: 14px;
  color: var(--muted);
  padding: 4px 0 10px;
}
</style>
