<script setup lang="ts">
import { Building2, Link2, RefreshCw, Search } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useFinderMutations, useLeads, type LeadFilters } from '@/api/queries'
import { ApiError } from '@/api/client'
import ManageCompaniesSheet from '@/components/finder/ManageCompaniesSheet.vue'
import LeadCard from '@/components/finder/LeadCard.vue'
import { refDebounced } from '@/lib/debounce'
import { zoned } from '@/lib/format'
import { useTimeZone, useToday } from '@/lib/useProfileTime'
import { useUi } from '@/stores/ui'

const router = useRouter()
const ui = useUi()
const tz = useTimeZone()
const today = useToday()
const f = useFinderMutations()

const search = ref('')
const q = refDebounced(search, 250)
const chips = reactive({ remote: false, hybrid: false, onsite: false, pay: false, week: false })
const filters = computed<LeadFilters>(() => ({
  q: q.value,
  workMode: chips.remote ? 'remote' : chips.hybrid ? 'hybrid' : chips.onsite ? 'onsite' : null,
  minPay: chips.pay ? 150000 : null,
  postedWithinDays: chips.week ? 7 : null,
}))
const leads = useLeads(filters)

function toggleMode(mode: 'remote' | 'hybrid' | 'onsite') {
  const next = !chips[mode]
  chips.remote = chips.hybrid = chips.onsite = false
  chips[mode] = next
}

const url = ref('')
const importError = ref<string | null>(null)
async function importLink() {
  importError.value = null
  try {
    const res = await f.importLink.mutateAsync(url.value.trim())
    url.value = ''
    if (res.application) router.push(`/finder/role/${res.application.id}`)
  } catch (e) {
    importError.value = e instanceof ApiError ? e.message : 'Import failed'
  }
}

async function refresh() {
  try {
    const r = await f.refresh.mutateAsync()
    ui.toast(r.companies ? `${r.new_leads} new role${r.new_leads === 1 ? '' : 's'} from ${r.companies} job board${r.companies === 1 ? '' : 's'}${r.errors.length ? ` · ${r.errors.length} failed` : ''}` : 'Add a job board to a company you follow first')
  } catch {
    /* toast shown */
  }
}

const manage = ref(false)
const synced = computed(() => {
  const s = leads.data.value?.last_synced_at
  return s ? `UPDATED ${zoned(s, tz.value).time}` : 'NOT REFRESHED YET'
})
</script>

<template>
  <div>
    <header class="screen-header">
      <h1 class="screen-title">Finder</h1>
      <button type="button" class="icon-btn" aria-label="Companies you follow" @click="manage = true">
        <Building2 :size="22" :stroke-width="1.8" />
      </button>
    </header>

    <label class="search">
      <span class="visually-hidden">Search roles</span>
      <Search :size="18" class="icon" aria-hidden="true" />
      <input v-model="search" type="search" class="input" placeholder="Search roles, companies, places" />
    </label>

    <section class="card import" aria-labelledby="import-title">
      <h2 id="import-title" class="card-title"><Link2 :size="16" class="accent" aria-hidden="true" />Import from a link</h2>
      <form class="row" @submit.prevent="importLink">
        <label class="grow">
          <span class="visually-hidden">Job posting URL</span>
          <input v-model="url" type="url" required class="input mono url" placeholder="Paste a job posting URL" />
        </label>
        <button type="submit" class="btn btn-primary" :disabled="f.importLink.isPending.value">
          {{ f.importLink.isPending.value ? 'Reading…' : 'Import' }}
        </button>
      </form>
      <p v-if="importError" class="error-text" role="alert">{{ importError }}</p>
      <p v-else class="hint muted">Pulls the title, company, pay and description into Saved.</p>
    </section>

    <div class="chip-row chips" role="group" aria-label="Filters">
      <button type="button" class="chip" :aria-pressed="chips.remote" @click="toggleMode('remote')"><span>Remote</span></button>
      <button type="button" class="chip" :aria-pressed="chips.hybrid" @click="toggleMode('hybrid')"><span>Hybrid</span></button>
      <button type="button" class="chip" :aria-pressed="chips.onsite" @click="toggleMode('onsite')"><span>On-site</span></button>
      <button type="button" class="chip" :aria-pressed="chips.pay" @click="chips.pay = !chips.pay"><span>$150K+</span></button>
      <button type="button" class="chip" :aria-pressed="chips.week" @click="chips.week = !chips.week"><span>Last 7 days</span></button>
    </div>

    <div class="section-head">
      <div>
        <h2 class="card-title">From companies you follow</h2>
        <div class="meta faint small">{{ leads.data.value?.followed_companies ?? 0 }} COMPANIES · {{ synced }}</div>
      </div>
      <button type="button" class="icon-btn" aria-label="Check job boards for new roles" title="Check job boards for new roles" :disabled="f.refresh.isPending.value" @click="refresh">
        <RefreshCw :size="18" :class="{ spin: f.refresh.isPending.value }" />
      </button>
    </div>

    <p v-if="leads.isPending.value" class="empty">Loading roles…</p>
    <p v-else-if="leads.isError.value" class="empty">{{ leads.error.value?.message }}</p>
    <div v-else-if="!leads.data.value?.leads.length" class="empty">
      <p>No roles match yet. Follow companies that use Greenhouse, Lever or Ashby to see their openings.</p>
      <button type="button" class="btn" @click="manage = true">Follow companies</button>
    </div>
    <ul v-else class="leads">
      <LeadCard
        v-for="l in leads.data.value.leads"
        :key="l.id"
        :lead="l"
        :today="today"
        :tz="tz"
        @save="f.save.mutate(l.id)"
        @unsave="f.unsave.mutate(l.id)"
        @dismiss="f.dismiss.mutate(l.id)"
      />
    </ul>

    <ManageCompaniesSheet v-if="manage" @close="manage = false" />
    <RouterView />
  </div>
</template>

<style scoped>
.search {
  display: block;
  position: relative;
  margin: 12px 20px 0;
}
.search .icon {
  position: absolute;
  left: 14px;
  top: 15px;
  color: var(--faint);
}
.search .input {
  min-height: 48px;
  padding-left: 42px;
  background: var(--surface);
  border-radius: 12px;
}
.import {
  margin: 12px 20px 0;
}
.accent {
  color: var(--accent);
}
.row {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.grow {
  flex: 1;
  min-width: 0;
  display: flex;
}
.url {
  font-size: 12.5px;
}
.hint,
.error-text {
  margin-top: 8px;
  font-size: 12.5px;
  line-height: 1.4;
}
.chips {
  margin-top: 12px;
}
.section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin: 16px 8px 8px 20px;
}
.small {
  font-size: 11px;
  margin-top: 2px;
}
.leads {
  list-style: none;
  margin: 0;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.empty .btn {
  margin-top: 12px;
}
.spin {
  animation: spin 1s linear infinite;
}
@media (min-width: 1024px) {
  .search,
  .import {
    margin-left: 32px;
    margin-right: 32px;
    max-width: 760px;
  }
  .chips {
    padding: 0 32px;
  }
  .section-head {
    margin: 24px 24px 12px 32px;
  }
  .leads {
    padding: 0 32px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
    gap: 14px;
  }
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
