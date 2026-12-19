<script setup lang="ts">
import { ChevronDown, ExternalLink, MoreHorizontal } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useApplication, useApplicationMutations, useCreateTask, useDeleteTask, useToggleTask } from '@/api/queries'
import type { ApplicationCreate, ContactLinkCreate, InterviewCreate, OfferUpsert, StageChange, TaskCreate } from '@/api/types'
import ContactsTab from '@/components/role/ContactsTab.vue'
import InterviewSheet from '@/components/role/InterviewSheet.vue'
import MoveStageSheet from '@/components/role/MoveStageSheet.vue'
import NextUpCard from '@/components/role/NextUpCard.vue'
import NotesTab from '@/components/role/NotesTab.vue'
import OfferCard from '@/components/role/OfferCard.vue'
import OfferSheet from '@/components/role/OfferSheet.vue'
import RemindersTab from '@/components/role/RemindersTab.vue'
import RoleForm from '@/components/role/RoleForm.vue'
import StageStepper from '@/components/role/StageStepper.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import MarkdownText from '@/components/ui/MarkdownText.vue'
import { formatPay, initials } from '@/lib/format'
import { CLOSE_REASONS, EMPLOYMENT_LABEL, STAGE_LABEL, WORK_MODE_LABEL } from '@/lib/stages'
import { useToday } from '@/lib/useProfileTime'

const props = defineProps<{ id: string; base: string }>()
const router = useRouter()

const q = useApplication(() => props.id)
const app = computed(() => q.data.value)
const m = useApplicationMutations(() => props.id)
const createTask = useCreateTask()
const toggleTask = useToggleTask()
const deleteTask = useDeleteTask()
const today = useToday()

type Tab = 'notes' | 'jd' | 'contacts' | 'reminders'
const tab = ref<Tab>('notes')
const sheet = ref<null | 'move' | 'interview' | 'offer' | 'edit' | 'menu'>(null)

const close = () => router.push(props.base)

const badge = computed(() => {
  const a = app.value
  if (!a) return ''
  if (a.stage === 'interview') return a.next_interview ? `Interview · Round ${a.next_interview.round}` : 'Interview'
  if (a.stage === 'closed') return `Closed · ${CLOSE_REASONS.find((r) => r.id === a.close_reason)?.label ?? ''}`
  return STAGE_LABEL[a.stage]
})

const subtitle = computed(() => {
  const a = app.value
  if (!a) return ''
  return [a.company.name, a.location, a.work_mode ? WORK_MODE_LABEL[a.work_mode] : null].filter(Boolean).join(' · ')
})

const chips = computed(() => {
  const a = app.value
  if (!a) return []
  return [
    formatPay(a.pay_min, a.pay_max, a.currency),
    a.employment_type ? EMPLOYMENT_LABEL[a.employment_type] : '',
    a.source ? a.source.replace('_', ' ') : '',
  ].filter(Boolean)
})

const prep = computed(() => {
  const tasks = app.value?.tasks.filter((t) => t.kind === 'prep') ?? []
  return { done: tasks.filter((t) => t.completed_at).length, total: tasks.length }
})

async function run<T>(p: Promise<T>, after?: () => void) {
  try {
    await p
    after?.()
  } catch {
    /* toast already shown by the mutation */
  }
}

const onMove = (body: StageChange) => run(m.moveStage.mutateAsync(body), () => (sheet.value = null))
const onInterview = (body: InterviewCreate) => run(m.addInterview.mutateAsync(body), () => (sheet.value = null))
const onOffer = (body: OfferUpsert) => run(m.upsertOffer.mutateAsync(body), () => (sheet.value = null))
const onEdit = (body: ApplicationCreate) => {
  const { stage: _stage, ...rest } = body
  void _stage
  run(m.update.mutateAsync(rest), () => (sheet.value = null))
}
const onArchive = () => {
  if (!confirm('Archive this role? It disappears from your pipeline and planner.')) return
  run(m.archive.mutateAsync(), close)
}
const onAddTask = (body: Omit<TaskCreate, 'application_id'>) => run(createTask.mutateAsync({ ...body, application_id: props.id }))
const onToggle = (id: string, done: boolean) => toggleTask.mutate({ id, done })
const onAddContact = (body: ContactLinkCreate) => m.linkContact.mutate(body)
</script>

<template>
  <BottomSheet :label="app ? `${app.title} at ${app.company.name}` : 'Role'" tall :show-title="false" @close="close">
    <template #head>
      <span v-if="app" class="monogram" :class="`stage-${app.stage}`" aria-hidden="true">{{ initials(app.company.name).slice(0, 1) }}</span>
      <span class="spacer" />
      <button v-if="app" type="button" class="icon-btn more" aria-label="More actions" @click="sheet = 'menu'">
        <MoreHorizontal :size="20" />
      </button>
    </template>

    <p v-if="q.isPending.value" class="empty">Loading…</p>
    <p v-else-if="q.isError.value" class="empty">{{ q.error.value?.message }}</p>

    <div v-else-if="app" class="detail">
      <div><span class="badge" :class="`stage-${app.stage}`">{{ badge }}</span></div>
      <h1 class="title">{{ app.title }}</h1>
      <p class="sub">{{ subtitle }}</p>
      <div v-if="chips.length" class="chips">
        <span v-for="c in chips" :key="c" class="chip-static mono">{{ c.toUpperCase() }}</span>
      </div>

      <StageStepper :app="app" class="block" />

      <NextUpCard
        class="block"
        :app="app"
        :prep-done="prep.done"
        :prep-total="prep.total"
        @schedule="sheet = 'interview'"
        @complete="(id) => m.updateInterview.mutate({ interviewId: id, status: 'completed' })"
        @prep="tab = 'reminders'"
      />

      <OfferCard v-if="app.offer" class="block" :offer="app.offer" @edit="sheet = 'offer'" />
      <button v-else-if="app.stage === 'offer'" type="button" class="btn btn-dashed block wide" @click="sheet = 'offer'">
        Add offer details
      </button>

      <nav class="tabs" aria-label="Role sections">
        <button type="button" :aria-pressed="tab === 'notes'" @click="tab = 'notes'">Notes<span class="mono n">{{ app.notes.length }}</span></button>
        <button type="button" :aria-pressed="tab === 'jd'" @click="tab = 'jd'">Job description</button>
        <button type="button" :aria-pressed="tab === 'contacts'" @click="tab = 'contacts'">Contacts<span class="mono n">{{ app.contacts.length }}</span></button>
        <button type="button" :aria-pressed="tab === 'reminders'" @click="tab = 'reminders'">
          Reminders<span class="mono n">{{ app.tasks.filter((t) => !t.completed_at).length }}</span>
        </button>
      </nav>

      <div class="panel">
        <NotesTab
          v-if="tab === 'notes'"
          :notes="app.notes"
          :busy="m.addNote.isPending.value"
          @add="(body) => m.addNote.mutate({ body_md: body })"
          @pin="(id, pinned) => m.updateNote.mutate({ noteId: id, pinned })"
          @remove="(id) => m.deleteNote.mutate(id)"
        />
        <div v-else-if="tab === 'jd'" class="jd">
          <div class="jd-head">
            <span class="meta faint">{{ app.source ? app.source.replace('_', ' ').toUpperCase() : 'DESCRIPTION' }}</span>
            <a v-if="app.job_url" :href="app.job_url" target="_blank" rel="noopener noreferrer" class="btn btn-ghost">
              Open posting<ExternalLink :size="14" aria-hidden="true" />
            </a>
          </div>
          <MarkdownText v-if="app.description_md" :source="app.description_md" />
          <p v-else class="empty">No description saved. Use Edit to paste one.</p>
        </div>
        <ContactsTab
          v-else-if="tab === 'contacts'"
          :contacts="app.contacts"
          :busy="m.linkContact.isPending.value"
          @add="onAddContact"
          @remove="(id) => m.unlinkContact.mutate(id)"
        />
        <RemindersTab
          v-else
          :tasks="app.tasks"
          :today="today"
          :busy="createTask.isPending.value"
          @add="onAddTask"
          @toggle="onToggle"
          @remove="(id) => deleteTask.mutate(id)"
        />
      </div>
    </div>

    <template v-if="app" #footer>
      <button type="button" class="btn edit" @click="sheet = 'edit'">Edit</button>
      <button type="button" class="btn btn-primary grow" @click="sheet = 'move'">
        Move stage<ChevronDown :size="16" aria-hidden="true" />
      </button>
    </template>
  </BottomSheet>

  <template v-if="app">
    <MoveStageSheet v-if="sheet === 'move'" :current="app.stage" :busy="m.moveStage.isPending.value" @close="sheet = null" @move="onMove" />
    <InterviewSheet v-if="sheet === 'interview'" :busy="m.addInterview.isPending.value" @close="sheet = null" @save="onInterview" />
    <OfferSheet v-if="sheet === 'offer'" :offer="app.offer ?? null" :busy="m.upsertOffer.isPending.value" @close="sheet = null" @save="onOffer" />
    <BottomSheet v-if="sheet === 'edit'" label="Edit role" tall @close="sheet = null">
      <RoleForm :initial="app" :busy="m.update.isPending.value" submit-label="Save changes" @submit="onEdit" />
    </BottomSheet>
    <BottomSheet v-if="sheet === 'menu'" label="Actions" @close="sheet = null">
      <div class="menu">
        <button type="button" class="btn" @click="sheet = 'interview'">Schedule an interview</button>
        <button type="button" class="btn" @click="sheet = 'offer'">{{ app.offer ? 'Edit offer' : 'Add offer details' }}</button>
        <button type="button" class="btn btn-danger" @click="onArchive">Archive role</button>
      </div>
    </BottomSheet>
  </template>
</template>

<style scoped>
.monogram {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 700;
  color: var(--s-tx);
  background: var(--s-bg);
  border: 1px solid var(--s-bd);
  box-shadow: var(--s-glow);
}
.spacer {
  flex: 1;
}
.more {
  color: var(--muted);
}
.detail {
  padding-top: 10px;
}
.title {
  margin-top: 10px;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.sub {
  margin-top: 4px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--muted);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}
.chip-static {
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  display: inline-flex;
  align-items: center;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}
.block {
  margin-top: 20px;
}
.wide {
  width: 100%;
}
.tabs {
  display: flex;
  gap: 18px;
  margin-top: 22px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs button {
  flex: none;
  height: var(--tap);
  padding: 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--faint);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
}
.tabs button[aria-pressed='true'] {
  color: var(--text);
  border-bottom-color: var(--accent);
}
.n {
  font-size: 11px;
  color: var(--faint);
}
.panel {
  margin-top: 16px;
}
.jd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}
.edit {
  width: 96px;
}
.grow {
  flex: 1;
}
.menu {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
