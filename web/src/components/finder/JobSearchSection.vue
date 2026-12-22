<script setup lang="ts">
import { MapPin, Settings2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useJobConnection, useJobMutations, useJobSearch } from '@/api/jobs'
import type { JobResult, Lead, WorkMode } from '@/api/types'
import { refDebounced } from '@/lib/debounce'
import AdzunaSheet from './AdzunaSheet.vue'
import LeadCard from './LeadCard.vue'

const props = defineProps<{ q: string; workMode: WorkMode | null; minPay: number | null; postedWithinDays: number | null; today: string; tz: string }>()
const router = useRouter()

const WHERE_KEY = 'pivot.job-place'
const place = ref(localStorage.getItem(WHERE_KEY) ?? '')
watch(place, (v) => localStorage.setItem(WHERE_KEY, v))

const connection = useJobConnection()
const connected = computed(() => connection.data.value?.connected ?? false)
// A longer pause than the local list's: each search uses the person's Adzuna allowance.
const filters = refDebounced(
  computed(() => ({ q: props.q.trim(), where: place.value.trim(), workMode: props.workMode, minPay: props.minPay, postedWithinDays: props.postedWithinDays })),
  700,
)
const search = useJobSearch(filters, connected)
const { save } = useJobMutations()
const jobs = computed(() => search.data.value?.pages.flatMap((p) => p.jobs) ?? [])
const total = computed(() => search.data.value?.pages[0]?.total ?? 0)
const settings = ref(false)

const asLead = (j: JobResult): Lead => ({
  id: j.id,
  title: j.title,
  company: { id: j.id, name: j.company_name },
  location: j.location,
  work_mode: j.work_mode,
  pay_min: j.pay_min,
  pay_max: j.pay_max,
  currency: j.currency,
  url: j.url,
  posted_at: j.posted_at,
  status: j.application_id ? 'saved' : 'new',
  is_new: false,
  application_id: j.application_id,
})
</script>

<template>
  <section v-if="connection.data.value" aria-labelledby="jobs-title">
    <div v-if="!connected" class="card connect">
      <h2 id="jobs-title" class="card-title">Search live jobs here</h2>
      <p class="muted text">Connect a free Adzuna key to search job boards in Pivot and save roles with one tap.</p>
      <button type="button" class="btn btn-primary" @click="settings = true">Connect Adzuna</button>
    </div>
    <template v-else>
      <div class="head">
        <div>
          <h2 id="jobs-title" class="card-title">Live jobs</h2>
          <a class="meta faint by" href="https://www.adzuna.com" target="_blank" rel="noopener noreferrer">
            <template v-if="filters.q.length >= 2 && search.isSuccess.value">{{ total.toLocaleString() }} FOUND · </template>JOBS BY ADZUNA
          </a>
        </div>
        <button type="button" class="icon-btn" aria-label="Job search settings" @click="settings = true"><Settings2 :size="18" /></button>
      </div>
      <label class="place">
        <span class="visually-hidden">City, state or postcode</span>
        <MapPin :size="16" class="pin" aria-hidden="true" />
        <input v-model="place" class="input" placeholder="Anywhere, or a city or postcode" maxlength="100" />
      </label>
      <p v-if="workMode && filters.q.length >= 2" class="tip muted">
        {{ workMode === 'onsite' ? "Adzuna can't filter for on-site jobs, so these include every work mode." : `Adzuna can't filter by work mode, so this searches for the word “${workMode}” too.` }}
      </p>
      <p v-if="filters.q.length < 2" class="empty">Type a role in the search box above to see live jobs.</p>
      <p v-else-if="search.isPending.value" class="empty">Searching…</p>
      <div v-else-if="search.isError.value && !jobs.length" class="empty" role="alert">
        <p>{{ search.error.value?.message }}</p>
        <button type="button" class="btn" @click="search.refetch()">Try again</button>
      </div>
      <p v-else-if="!jobs.length" class="empty">No jobs found. Try fewer words or a wider place.</p>
      <template v-else>
        <ul class="jobs">
          <LeadCard
            v-for="j in jobs" :key="j.id" :lead="asLead(j)" :today="today" :tz="tz" external :estimated="j.pay_estimated"
            :busy="save.isPending.value && save.variables.value?.id === j.id"
            @save="save.mutate(j)" @open="router.push(`/finder/role/${j.application_id}`)"
          />
        </ul>
        <button v-if="search.hasNextPage.value" type="button" class="btn more" :disabled="search.isFetchingNextPage.value" @click="search.fetchNextPage()">
          {{ search.isFetchingNextPage.value ? 'Loading…' : 'Show more jobs' }}
        </button>
      </template>
    </template>
    <AdzunaSheet v-if="settings" :connection="connection.data.value" @close="settings = false" />
  </section>
</template>

<style scoped>
.connect {
  margin: 12px 20px 0;
}
.text {
  margin: 6px 0 12px;
  font-size: 14px;
  line-height: 1.5;
}
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin: 16px 8px 8px 20px;
}
.by {
  font-size: 11px;
  text-decoration: none;
}
.place {
  position: relative;
  display: block;
  margin: 0 20px 12px;
}
.pin {
  position: absolute;
  left: 13px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--faint);
}
.place .input {
  width: 100%;
  padding-left: 38px;
}
.tip {
  margin: 0 20px 10px;
  font-size: 12.5px;
  line-height: 1.4;
}
.jobs {
  list-style: none;
  margin: 0;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.more {
  display: flex;
  margin: 12px 16px 0;
}
@media (min-width: 1024px) {
  .connect,
  .place {
    margin-left: 32px;
    margin-right: 32px;
    max-width: 720px;
  }
  .head {
    margin-left: 32px;
    margin-right: 24px;
  }
  .tip {
    margin-left: 32px;
  }
  .jobs {
    padding: 0 32px;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .more {
    display: inline-flex;
    margin-left: 32px;
  }
}
</style>
