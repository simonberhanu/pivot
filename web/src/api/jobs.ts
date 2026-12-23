/** Live job search (Himalayas) inside Finder. */
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useUi } from '@/stores/ui'
import { api, qs } from './client'
import type { ApplicationCard, JobSearch } from './types'
import { invalidateWork } from './queries'

const SEARCH = ['jobs', 'search']

export interface JobFilters {
  q: string
  country: string
  minPay: number | null
  postedWithinDays: number | null
}

export function useJobSearch(filters: MaybeRefOrGetter<JobFilters>, enabled: MaybeRefOrGetter<boolean>) {
  return useInfiniteQuery({
    queryKey: computed(() => [...SEARCH, toValue(filters)]),
    queryFn: ({ pageParam }) => {
      const f = toValue(filters)
      return api<JobSearch>(
        `/jobs/search${qs({ q: f.q, country: f.country, min_pay: f.minPay, posted_within_days: f.postedWithinDays, page: pageParam })}`,
      )
    },
    initialPageParam: 1,
    getNextPageParam: (last) => last.next_page,
    enabled: computed(() => toValue(enabled) && toValue(filters).q.length >= 2),
    // Himalayas is free and shared by everyone, and refreshes about hourly, so don't repeat searches needlessly.
    staleTime: 15 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  })
}

export function useSaveJob() {
  const qc = useQueryClient()
  const ui = useUi()
  return useMutation({
    mutationFn: (id: string) => api<ApplicationCard>('/jobs/save', { method: 'POST', json: { id } }),
    onSuccess: (app, id) => {
      // Mark it saved in the results already on screen instead of searching again.
      qc.setQueriesData<{ pages: JobSearch[]; pageParams: unknown[] }>({ queryKey: SEARCH }, (d) =>
        d && { ...d, pages: d.pages.map((p) => ({ ...p, jobs: p.jobs.map((x) => (x.id === id ? { ...x, application_id: app.id } : x)) })) },
      )
      invalidateWork(qc)
      ui.toast('Added to Saved')
    },
    onError: (e) => ui.toast(e.message),
  })
}
