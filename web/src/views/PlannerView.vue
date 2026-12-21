<script setup lang="ts">
import { CalendarDays, ChevronDown, Plus } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { useApplications, useCreateTask, useDoneTasks, usePlanner, useToggleTask } from '@/api/queries'
import type { PlannerItem, TaskKind } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'
import { addDays, hhmm, monoDate, monoShortDate } from '@/lib/format'
import { TASK_KIND } from '@/lib/stages'

const q = usePlanner()
const toggle = useToggleTask()
const createTask = useCreateTask()

type Kind = 'all' | TaskKind | 'interview'
const kind = ref<Kind>('all')
const KINDS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'prep', label: 'Prep' },
  { id: 'follow_up', label: 'Follow-ups' },
  { id: 'deadline', label: 'Deadlines' },
  { id: 'interview', label: 'Interviews' },
]
const visible = (i: PlannerItem) => kind.value === 'all' || i.kind === kind.value

const week = computed(() => {
  const data = q.data.value
  if (!data) return []
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(data.start, i)
    const items = data.days.find((d) => d.date === date)?.items ?? []
    const dots = [...new Set(items.map((x) => TASK_KIND[x.kind].scope))].slice(0, 3)
    const [dow, , num] = monoDate(date).split(' ')
    return { date, dow, num: Number(num), dots, count: items.length }
  })
})

const days = computed(() => {
  const data = q.data.value
  if (!data) return []
  return data.days
    .map((d) => ({ ...d, items: d.items.filter(visible) }))
    .filter((d) => d.items.length)
})
const overdue = computed(() => (q.data.value?.overdue ?? []).filter(visible))

function dayName(date: string) {
  const today = q.data.value?.today
  if (date === today) return 'Today'
  if (today && date === addDays(today, 1)) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

function jump(date: string) {
  document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// ---------- add task ----------
const adding = ref(false)
const apps = useApplications(null, adding)
const form = reactive({ title: '', kind: 'prep' as TaskKind, due_on: '', due_time: '', application_id: '' })
async function add() {
  try {
    await createTask.mutateAsync({
      title: form.title.trim(),
      kind: form.kind,
      due_on: form.due_on || q.data.value?.today || null,
      due_time: form.due_time || null,
      application_id: form.application_id || null,
    })
    Object.assign(form, { title: '', kind: 'prep', due_on: '', due_time: '', application_id: '' })
    adding.value = false
  } catch {
    /* toast shown */
  }
}
const showDone = ref(false)
const done = useDoneTasks(showDone)
</script>

<template>
  <div>
    <header class="screen-header">
      <h1 class="screen-title">Planner</h1>
      <div class="tools">
        <RefreshButton />
        <button type="button" class="icon-btn" aria-label="Add task" @click="adding = true">
          <span class="add-btn-inner"><Plus :size="18" :stroke-width="2.2" /></span>
        </button>
      </div>
    </header>

    <div class="week" role="group" aria-label="This week">
      <button
        v-for="d in week"
        :key="d.date"
        type="button"
        class="day"
        :class="{ today: d.date === q.data.value?.today }"
        :aria-label="`${d.dow} ${d.num}, ${d.count ? `${d.count} items` : 'nothing planned'}`"
        :disabled="!d.count"
        @click="jump(d.date)"
      >
        <span class="dow mono">{{ d.dow }}</span>
        <span class="num">{{ d.num }}</span>
        <span class="dots" aria-hidden="true"><span v-for="s in d.dots" :key="s" :class="s" /></span>
      </button>
    </div>

    <div class="chip-row kinds" role="group" aria-label="Show">
      <button v-for="k in KINDS" :key="k.id" type="button" class="chip" :aria-pressed="kind === k.id" @click="kind = k.id">
        <span>{{ k.label }}</span>
      </button>
    </div>

    <main class="stack days">
      <p v-if="q.isPending.value" class="empty">Loading your week…</p>
      <p v-else-if="q.isError.value" class="empty">{{ q.error.value?.message }}</p>
      <template v-else-if="q.data.value">
        <section v-if="overdue.length" class="card" aria-labelledby="overdue">
          <h2 id="overdue" class="card-title late">Overdue<span class="count">{{ overdue.length }}</span></h2>
          <ul class="items">
            <li v-for="i in overdue" :key="i.id" class="item">
              <input type="checkbox" class="check" :aria-label="i.title" :checked="i.done" @change="toggle.mutate({ id: i.id, done: ($event.target as HTMLInputElement).checked })" />
              <div class="text">
                <div class="title">{{ i.title }}</div>
                <div class="role">{{ i.application ? `${i.application.company_name} · ${i.application.title}` : '' }}</div>
              </div>
              <div class="side">
                <span class="mono when">{{ monoDate(i.date).slice(4) }}</span>
                <span class="tag" :class="TASK_KIND[i.kind].scope">{{ TASK_KIND[i.kind].tag }}</span>
              </div>
            </li>
          </ul>
        </section>

        <p v-if="!days.length" class="card empty">Nothing planned this week. Add prep for your next interview or a follow-up.</p>

        <section v-for="d in days" :id="`day-${d.date}`" :key="d.date" class="card" :aria-label="dayName(d.date)">
          <div class="day-head">
            <h2 class="card-title">{{ dayName(d.date) }}<span class="count">{{ monoShortDate(d.date) }}</span></h2>
            <span class="count">{{ d.items.length }} {{ d.items.length === 1 ? 'ITEM' : 'ITEMS' }}</span>
          </div>
          <ul class="items">
            <li v-for="i in d.items" :key="i.id" class="item">
              <span v-if="i.type === 'interview'" class="event stage-interview" aria-hidden="true"><CalendarDays :size="13" :stroke-width="2.4" /></span>
              <input v-else type="checkbox" class="check" :aria-label="i.title" :checked="i.done" @change="toggle.mutate({ id: i.id, done: ($event.target as HTMLInputElement).checked })" />
              <RouterLink v-if="i.application" :to="`/planner/role/${i.application.id}`" class="text">
                <div class="title" :class="{ done: i.done }">{{ i.title }}</div>
                <div class="role">{{ i.application.company_name }} · {{ i.detail ?? i.application.title }}</div>
              </RouterLink>
              <div v-else class="text">
                <div class="title" :class="{ done: i.done }">{{ i.title }}</div>
              </div>
              <div class="side">
                <span class="mono when">{{ hhmm(i.time) || '—' }}</span>
                <span class="tag" :class="TASK_KIND[i.kind].scope">{{ TASK_KIND[i.kind].tag }}</span>
              </div>
            </li>
          </ul>
        </section>

        <button type="button" class="btn done-btn" :aria-expanded="showDone" @click="showDone = !showDone">
          <span>Completed this week<span class="mono faint n">{{ q.data.value.completed_this_week }}</span></span>
          <ChevronDown :size="16" aria-hidden="true" />
        </button>
        <section v-if="showDone" class="card" aria-label="Completed this week">
          <p v-if="!done.data.value?.length" class="empty">Nothing ticked off this week yet.</p>
          <ul v-else class="items">
            <li v-for="t in done.data.value" :key="t.id" class="item">
              <input type="checkbox" class="check" :aria-label="t.title" checked @change="toggle.mutate({ id: t.id, done: false })" />
              <div class="text">
                <div class="title done">{{ t.title }}</div>
                <div class="role">{{ t.application ? `${t.application.company_name} · ${t.application.title}` : '' }}</div>
              </div>
              <span class="tag" :class="TASK_KIND[t.kind].scope">{{ TASK_KIND[t.kind].tag }}</span>
            </li>
          </ul>
        </section>
      </template>
    </main>

    <BottomSheet v-if="adding" label="Add a task" @close="adding = false">
      <form class="form" @submit.prevent="add">
        <label class="field"><span>What needs doing?</span><input v-model="form.title" class="input" required maxlength="300" /></label>
        <div class="form-grid">
          <label class="field">
            <span>Type</span>
            <select v-model="form.kind" class="input">
              <option v-for="k in ['prep', 'follow_up', 'deadline', 'other'] as TaskKind[]" :key="k" :value="k">{{ TASK_KIND[k].tag }}</option>
            </select>
          </label>
          <label class="field"><span>Due</span><input v-model="form.due_on" class="input" type="date" /></label>
          <label class="field"><span>Time</span><input v-model="form.due_time" class="input" type="time" /></label>
          <label class="field">
            <span>Role</span>
            <select v-model="form.application_id" class="input">
              <option value="">None</option>
              <option v-for="a in apps.data.value ?? []" :key="a.id" :value="a.id">{{ a.company.name }} · {{ a.title }}</option>
            </select>
          </label>
        </div>
        <button type="submit" class="btn btn-primary" :disabled="createTask.isPending.value">Add task</button>
      </form>
    </BottomSheet>

    <RouterView />
  </div>
</template>

<style scoped>
.tools {
  display: flex;
  align-items: center;
}
.week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin: 14px 16px 0;
}
.day {
  height: 66px;
  padding: 8px 0 6px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
}
.day:disabled {
  cursor: default;
}
.day.today {
  background: var(--btn);
  border-color: var(--btn);
  color: var(--btn-text);
  box-shadow: var(--btn-glow);
}
.dow {
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--faint);
}
.today .dow {
  color: inherit;
  opacity: 0.85;
}
.num {
  font-size: 17px;
  font-weight: 600;
  line-height: 1;
}
.dots {
  height: 5px;
  display: flex;
  gap: 3px;
}
.dots span {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--s-dot);
}
.today .dots span {
  background: var(--btn-text);
}
.kinds {
  margin-top: 10px;
}
@media (min-width: 1024px) {
  .week {
    margin: 18px 32px 0;
    max-width: 760px;
  }
  .days {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
    align-items: start;
    gap: 16px;
  }
}
.day-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.late {
  color: var(--danger);
}
.items {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 0;
}
.item + .item {
  border-top: 1px solid var(--border);
}
.event {
  width: 20px;
  height: 20px;
  flex: none;
  margin-top: 1px;
  border-radius: 6px;
  background: var(--s-bg);
  color: var(--s-tx);
  display: flex;
  align-items: center;
  justify-content: center;
}
.text {
  flex: 1;
  min-width: 0;
}
.title {
  font-size: 15px;
  line-height: 1.35;
}
.title.done {
  text-decoration: line-through;
  color: var(--faint);
}
.role {
  margin-top: 2px;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--muted);
}
.side {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.when {
  font-size: 12px;
  font-weight: 500;
}
.done-btn {
  justify-content: space-between;
  border-radius: 14px;
  background: none;
}
.n {
  margin-left: 8px;
  font-size: 12px;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
