<script setup lang="ts">
import { Moon, Plus, Search, SlidersHorizontal, Sun } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useApplications, usePipeline } from '@/api/queries'
import type { OpenStage } from '@/api/types'
import StageGroup from '@/components/pipeline/StageGroup.vue'
import StagePills from '@/components/pipeline/StagePills.vue'
import UpcomingCard from '@/components/pipeline/UpcomingCard.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import PivotLogo from '@/components/ui/PivotLogo.vue'
import RefreshButton from '@/components/ui/RefreshButton.vue'
import { useIsDesktop } from '@/lib/useMedia'
import { WORK_MODE_LABEL } from '@/lib/stages'
import { useUi } from '@/stores/ui'
import SearchSheet from './SearchSheet.vue'

const ui = useUi()
const router = useRouter()
const q = usePipeline(() => ui.workMode)
const closed = useApplications('closed', () => ui.stageFilter === 'closed')
const sheet = ref<null | 'search' | 'filter'>(null)

const isDesktop = useIsDesktop()
const ORDER: OpenStage[] = ['interview', 'offer', 'applied', 'saved']
/** Desktop shows the stages as columns, left to right in pipeline order. */
const BOARD: OpenStage[] = ['saved', 'applied', 'interview', 'offer']
/** Phones: unfiltered, each group shows its first two roles, like the mockups. Desktop: every role. */
const groups = computed(() => {
  const data = q.data.value
  if (!data || ui.stageFilter === 'closed') return []
  const stages = ui.stageFilter ? [ui.stageFilter as OpenStage] : isDesktop.value ? BOARD : ORDER
  return stages
    .map((s) => ({ stage: s, apps: data.groups[s], total: data.counts[s], limit: ui.stageFilter || isDesktop.value ? undefined : 2 }))
    .filter((g) => g.apps.length > 0 || ui.stageFilter || isDesktop.value)
})
const isEmpty = computed(() => {
  const c = q.data.value?.counts
  return !!c && c.saved + c.applied + c.interview + c.offer === 0
})
</script>

<template>
  <div>
    <header class="screen-header">
      <h1><PivotLogo class="mobile-only" /><span class="screen-title desktop-only">Pipeline</span></h1>
      <div class="tools">
        <button
          type="button"
          class="icon-btn mobile-only"
          :aria-label="ui.isDark ? 'Switch to light mode' : 'Switch to dark mode'"
          @click="ui.toggleDark()"
        >
          <component :is="ui.isDark ? Sun : Moon" :size="21" :stroke-width="1.8" />
        </button>
        <RefreshButton />
        <button type="button" class="icon-btn" aria-label="Search" @click="sheet = 'search'"><Search :size="22" :stroke-width="1.8" /></button>
        <button
          type="button"
          class="icon-btn"
          :class="{ on: ui.workMode || ui.stageFilter === 'closed' }"
          aria-label="Filter"
          @click="sheet = 'filter'"
        >
          <SlidersHorizontal :size="22" :stroke-width="1.8" />
        </button>
        <RouterLink to="/pipeline/new" class="icon-btn" aria-label="Add application">
          <span class="add-btn-inner"><Plus :size="18" :stroke-width="2.2" /></span>
        </RouterLink>
      </div>
    </header>

    <StagePills :counts="q.data.value?.counts" />

    <main class="stack">
      <p v-if="q.isPending.value" class="empty">Loading your pipeline…</p>
      <div v-else-if="q.isError.value" class="card empty">
        <p>{{ q.error.value?.message }}</p>
        <button type="button" class="btn" @click="q.refetch()">Try again</button>
      </div>
      <template v-else-if="q.data.value">
        <div v-if="ui.workMode" class="filter-note meta faint">
          SHOWING {{ WORK_MODE_LABEL[ui.workMode].toUpperCase() }} ROLES ·
          <button type="button" class="btn btn-ghost clear" @click="ui.workMode = null">Clear</button>
        </div>

        <div v-if="isEmpty && !ui.stageFilter" class="card empty">
          <p>Your pipeline is empty. Add a role you're eyeing, or find one in Finder.</p>
          <div class="empty-actions">
            <RouterLink to="/pipeline/new" class="btn btn-primary">Add a role</RouterLink>
            <RouterLink to="/finder" class="btn">Open Finder</RouterLink>
          </div>
        </div>

        <div class="layout">
        <div class="board" :class="{ single: !!ui.stageFilter }">
        <StageGroup
          v-for="g in groups"
          :key="g.stage"
          :stage="g.stage"
          :apps="g.apps"
          :total="g.total"
          :limit="g.limit"
          base="/pipeline"
          @show-all="ui.stageFilter = g.stage"
        />
        <p v-if="ui.stageFilter && ui.stageFilter !== 'closed' && !q.data.value.groups[ui.stageFilter as OpenStage].length" class="empty">
          Nothing here yet.
        </p>

        <StageGroup
          v-if="ui.stageFilter === 'closed' && closed.data.value"
          stage="closed"
          :apps="closed.data.value"
          :total="closed.data.value.length"
          base="/pipeline"
        />

        </div>
        <aside class="rail"><UpcomingCard :tasks="q.data.value.upcoming" :today="q.data.value.today" /></aside>
        </div>
      </template>
    </main>

    <SearchSheet v-if="sheet === 'search'" @close="sheet = null" @open="(id) => router.push(`/pipeline/role/${id}`)" />
    <BottomSheet v-if="sheet === 'filter'" label="Filter" @close="sheet = null">
      <fieldset class="opts">
        <legend>Work mode</legend>
        <label class="radio"><input v-model="ui.workMode" type="radio" :value="null" />Any</label>
        <label v-for="(label, id) in WORK_MODE_LABEL" :key="id" class="radio">
          <input v-model="ui.workMode" type="radio" :value="id" />{{ label }}
        </label>
      </fieldset>
      <fieldset class="opts">
        <legend>Archive</legend>
        <label class="radio">
          <input
            type="checkbox"
            :checked="ui.stageFilter === 'closed'"
            @change="ui.stageFilter = ($event.target as HTMLInputElement).checked ? 'closed' : null"
          />Show closed roles
          <span class="mono faint">{{ q.data.value?.counts.closed ?? '' }}</span>
        </label>
      </fieldset>
      <button type="button" class="btn btn-primary done" @click="sheet = null">Done</button>
    </BottomSheet>

    <RouterView v-slot="{ Component }">
      <component :is="Component" />
    </RouterView>
  </div>
</template>

<style scoped>
.layout,
.board {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
@media (min-width: 1024px) {
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
    align-items: start;
    gap: 20px;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    align-items: start;
    gap: 16px;
  }
  .board.single {
    grid-template-columns: minmax(0, 720px);
  }
  .rail {
    position: sticky;
    top: 20px;
  }
}
.tools {
  display: flex;
  align-items: center;
}
.icon-btn.on {
  color: var(--accent);
}
.filter-note {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 4px;
}
.clear {
  min-height: 32px;
  font-family: var(--font-ui);
}
.empty-actions {
  display: flex;
  gap: 8px;
  justify-content: center;
  margin-top: 14px;
}
.opts {
  border: 0;
  margin: 0 0 16px;
  padding: 0;
}
legend {
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 4px;
}
.radio {
  min-height: var(--tap);
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 15px;
}
.radio input {
  width: 20px;
  height: 20px;
  accent-color: var(--check);
}
.done {
  width: 100%;
}
</style>
