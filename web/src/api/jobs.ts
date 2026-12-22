/** Job search (Adzuna) inside Finder. */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useUi } from '@/stores/ui'
import { api, qs } from './client'
import type { ApplicationCard, JobConnection, JobResult, JobSearch } from './types'
import { invalidateWork } from './queries'

const CONNECTION = ['jobs', 'connection']
const SEARCH = ['jobs', 'search']

export interface JobFilters {
  q: string
  where: string
  workMode: string | null
  minPay: number | null
  postedWithinDays: number | null
}

export const useJobConnection = () =>
  useQuery({ queryKey: CONNECTION, queryFn: () => api<JobConnection>('/jobs/connection'), staleTime: Infinity })

export function useJobSearch(filters: MaybeRefOrGetter<JobFilters>, connected: MaybeRefOrGetter<boolean>) {
  return useInfiniteQuery({
    queryKey: computed(() => [...SEARCH, toValue(filters)]),
    queryFn: ({ pageParam }) => {
      const f = toValue(filters)
      return api<JobSearch>(
        `/jobs/search${qs({ q: f.q, where: f.where, work_mode: f.workMode, min_pay: f.minPay, posted_within_days: f.postedWithinDays, page: pageParam })}`,
      )
    },
    initialPageParam: 1,
    getNextPageParam: (last) => last.next_page,
    enabled: computed(() => toValue(connected) && toValue(filters).q.length >= 2),
    // Searches count against the person's free Adzuna allowance, so don't repeat them needlessly.
    staleTime: 15 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  })
}

export function useJobMutations() {
  const qc = useQueryClient()
  const ui = useUi()
  return {
    connect: useMutation({
      mutationFn: (b: { app_id?: string; app_key?: string; country: string }) => api<JobConnection>('/jobs/connection', { method: 'PUT', json: b }),
      onSuccess: (c) => {
        qc.setQueryData(CONNECTION, c)
        qc.removeQueries({ queryKey: SEARCH })
      },
    }),
    disconnect: useMutation({
      mutationFn: () => api<void>('/jobs/connection', { method: 'DELETE' }),
      onSuccess: () => {
        qc.removeQueries({ queryKey: SEARCH })
        qc.invalidateQueries({ queryKey: CONNECTION })
      },
      onError: (e) => ui.toast(e.message),
    }),
    save: useMutation({
      mutationFn: (j: JobResult) =>
        // Pay that Adzuna only guessed is not saved as if the employer had stated it.
        api<ApplicationCard>('/jobs/save', { method: 'POST', json: j.pay_estimated ? { ...j, pay_min: null, pay_max: null } : j }),
      onSuccess: (app, job) => {
        // Mark it saved in the results already on screen instead of searching again.
        qc.setQueriesData<{ pages: JobSearch[]; pageParams: unknown[] }>({ queryKey: SEARCH }, (d) =>
          d && { ...d, pages: d.pages.map((p) => ({ ...p, jobs: p.jobs.map((x) => (x.id === job.id ? { ...x, application_id: app.id } : x)) })) },
        )
        invalidateWork(qc)
        ui.toast('Added to Saved')
      },
      onError: (e) => ui.toast(e.message),
    }),
  }
}
