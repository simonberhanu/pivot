<script setup lang="ts">
import { MapPin } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useJobSearch, useSaveJob } from '@/api/jobs'
import type { JobResult, Lead, WorkMode } from '@/api/types'
import { COUNTRIES } from '@/lib/countries'
import { refDebounced } from '@/lib/debounce'
import LeadCard from './LeadCard.vue'

const props = defineProps<{ q: string; workMode: WorkMode | null; minPay: number | null; postedWithinDays: number | null; today: string; tz: string }>()
const router = useRouter()

const COUNTRY_KEY = 'pivot.job-country'
const country = ref(localStorage.getItem(COUNTRY_KEY) ?? 'us')
watch(country, (v) => localStorage.setItem(COUNTRY_KEY, v))

// Everything on Himalayas is remote, so there is nothing to ask for when you want hybrid or on-site.
const remoteOk = computed(() => props.workMode === null || props.workMode === 'remote')
const filters = refDebounced(
  computed(() => ({ q: props.q.trim(), country: country.value, minPay: props.minPay, postedWithinDays: props.postedWithinDays })),
  600,
)
const search = useJobSearch(filters, remoteOk)
const save = useSaveJob()
/** Results can shift between pages while you scroll, so drop repeats. */
const jobs = computed(() => [...new Map(search.data.value?.pages.flatMap((p) => p.jobs).map((j) => [j.id, j])).values()])
const total = computed(() => search.data.value?.pages[0]?.total ?? null)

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
  <section aria-labelledby="jobs-title">
    <div class="head">
      <h2 id="jobs-title" class="card-title">Live remote jobs</h2>
      <div class="meta faint by">
        <template v-if="remoteOk && filters.q.length >= 2 && total !== null">{{ total.toLocaleString() }} FOUND · </template>JOBS FROM
        <a href="https://himalayas.app" target="_blank" rel="noopener noreferrer">HIMALAYAS</a>
      </div>
    </div>
    <p v-if="!remoteOk" class="empty">Himalayas only lists remote jobs. Turn off the {{ workMode === 'hybrid' ? 'Hybrid' : 'On-site' }} filter to see them.</p>
    <template v-else>
      <label class="place">
        <span class="visually-hidden">Where you'll work from</span>
        <MapPin :size="16" class="pin" aria-hidden="true" />
        <select v-model="country" class="input">
          <option value="">Open to any country</option>
          <option v-for="c in COUNTRIES" :key="c.id" :value="c.id">Open to {{ c.name }}</option>
        </select>
      </label>
      <p v-if="filters.q.length < 2" class="empty">Type a role in the search box above to see live jobs.</p>
      <p v-else-if="search.isPending.value" class="empty">Searching…</p>
      <div v-else-if="search.isError.value && !jobs.length" class="empty" role="alert">
        <p>{{ search.error.value?.message }}</p>
        <button type="button" class="btn" @click="search.refetch()">Try again</button>
      </div>
      <template v-else>
        <p v-if="!jobs.length" class="empty">
          {{ search.hasNextPage.value ? 'No matches in the first results.' : 'No jobs found. Try fewer words or fewer filters.' }}
        </p>
        <ul v-else class="jobs">
          <LeadCard
            v-for="j in jobs" :key="j.id" :lead="asLead(j)" :today="today" :tz="tz" external :pay-text="j.pay_text"
            :busy="save.isPending.value && save.variables.value === j.id"
            @save="save.mutate(j.id)" @open="router.push(`/finder/role/${j.application_id}`)"
          />
        </ul>
        <button v-if="search.hasNextPage.value" type="button" class="btn more" :disabled="search.isFetchingNextPage.value" @click="search.fetchNextPage()">
          {{ search.isFetchingNextPage.value ? 'Loading…' : 'Show more jobs' }}
        </button>
      </template>
    </template>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin: 16px 20px 8px;
  gap: 12px;
}
.by {
  font-size: 11px;
  text-align: right;
}
.by a {
  text-decoration: underline;
  text-underline-offset: 3px;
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
  .place {
    margin-left: 32px;
    margin-right: 32px;
    max-width: 720px;
  }
  .head {
    margin-left: 32px;
    margin-right: 32px;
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
