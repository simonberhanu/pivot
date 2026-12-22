/** Server state: one hook per screen query, mutations invalidate what they touch. */

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { api, qs } from './client'
import type {
  ApplicationCard,
  ApplicationCreate,
  ApplicationDetail,
  ApplicationUpdate,
  Company,
  CompanyCreate,
  CompanyUpdate,
  ContactLinkCreate,
  ImportResult,
  Interview,
  InterviewCreate,
  Lead,
  LeadList,
  LinkedContact,
  Note,
  Offer,
  OfferUpsert,
  Pipeline,
  Planner,
  Profile,
  ProfileUpdate,
  RefreshResult,
  SearchResult,
  Stage,
  StageChange,
  Task,
  TaskCreate,
  TaskUpdate,
  WorkMode,
} from './types'

export const keys = {
  pipeline: ['pipeline'] as const,
  applications: ['applications'] as const,
  application: (id: string) => ['application', id] as const,
  planner: ['planner'] as const,
  leads: ['leads'] as const,
  companies: ['companies'] as const,
  me: ['me'] as const,
  search: (q: string) => ['search', q] as const,
}

/** Everything that shows an application or a task. */
export function invalidateWork(qc: QueryClient, appId?: string) {
  qc.invalidateQueries({ queryKey: keys.pipeline })
  qc.invalidateQueries({ queryKey: keys.planner })
  qc.invalidateQueries({ queryKey: keys.applications })
  qc.invalidateQueries({ queryKey: ['search'] })
  if (appId) qc.invalidateQueries({ queryKey: keys.application(appId) })
}

function useToastOnError() {
  const ui = useUi()
  return (err: Error) => ui.toast(err.message)
}

// ---------- queries ----------

export function useMe() {
  const session = useSession()
  return useQuery({
    queryKey: keys.me,
    queryFn: () => api<Profile>('/me'),
    staleTime: 60_000,
    enabled: computed(() => session.config !== null && !session.needsSignIn),
  })
}

export function usePipeline(workMode: MaybeRefOrGetter<WorkMode | null>) {
  return useQuery({
    queryKey: computed(() => [...keys.pipeline, toValue(workMode)]),
    queryFn: () => api<Pipeline>(`/pipeline${qs({ work_mode: toValue(workMode) })}`),
  })
}

export function useApplications(stage: MaybeRefOrGetter<Stage | null>, enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => [...keys.applications, toValue(stage)]),
    queryFn: () => api<ApplicationCard[]>(`/applications${qs({ stage: toValue(stage) })}`),
    enabled: computed(() => toValue(enabled)),
  })
}

export function useApplication(id: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => keys.application(toValue(id))),
    queryFn: () => api<ApplicationDetail>(`/applications/${toValue(id)}`),
  })
}

export function usePlanner() {
  return useQuery({ queryKey: keys.planner, queryFn: () => api<Planner>('/planner?days=7') })
}

export interface LeadFilters {
  q: string
  workMode: WorkMode | null
  minPay: number | null
  postedWithinDays: number | null
}

export function useLeads(filters: MaybeRefOrGetter<LeadFilters>) {
  return useQuery({
    queryKey: computed(() => [...keys.leads, toValue(filters)]),
    queryFn: () => {
      const f = toValue(filters)
      return api<LeadList>(
        `/finder/leads${qs({ q: f.q, work_mode: f.workMode, min_pay: f.minPay, posted_within_days: f.postedWithinDays })}`,
      )
    },
    placeholderData: (prev) => prev,
  })
}

/** Tasks ticked off in the last seven days (newest first). */
export function useDoneTasks(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: [...keys.planner, 'done'],
    queryFn: async () => {
      const weekAgo = Date.now() - 7 * 86_400_000
      const tasks = await api<Task[]>('/tasks?status=done')
      return tasks
        .filter((t) => t.completed_at && Date.parse(t.completed_at) >= weekAgo)
        .sort((a, b) => Date.parse(b.completed_at!) - Date.parse(a.completed_at!))
    },
    enabled: computed(() => toValue(enabled)),
  })
}

export function useCompanies() {
  return useQuery({ queryKey: keys.companies, queryFn: () => api<Company[]>('/companies') })
}

export function useSearch(q: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => keys.search(toValue(q).trim())),
    queryFn: () => api<SearchResult>(`/search${qs({ q: toValue(q).trim() })}`),
    enabled: computed(() => toValue(q).trim().length > 0),
    placeholderData: (prev) => prev,
  })
}

// ---------- mutations ----------

export function useCreateApplication() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ApplicationCreate) => api<ApplicationDetail>('/applications', { method: 'POST', json: body }),
    onSuccess: (app) => {
      qc.setQueryData(keys.application(app.id), app)
      invalidateWork(qc)
    },
    onError: useToastOnError(),
  })
}

export function useApplicationMutations(id: MaybeRefOrGetter<string>) {
  const qc = useQueryClient()
  const onError = useToastOnError()
  const path = () => `/applications/${toValue(id)}`
  const store = (app: ApplicationDetail) => {
    qc.setQueryData(keys.application(app.id), app)
    invalidateWork(qc)
  }
  const refresh = () => invalidateWork(qc, toValue(id))

  return {
    update: useMutation({
      mutationFn: (body: ApplicationUpdate) => api<ApplicationDetail>(path(), { method: 'PATCH', json: body }),
      onSuccess: store,
      onError,
    }),
    moveStage: useMutation({
      mutationFn: (body: StageChange) => api<ApplicationDetail>(`${path()}/stage`, { method: 'POST', json: body }),
      onSuccess: store,
      onError,
    }),
    archive: useMutation({
      mutationFn: () => api<void>(path(), { method: 'DELETE' }),
      onSuccess: () => invalidateWork(qc),
      onError,
    }),
    addNote: useMutation({
      mutationFn: (body: { body_md: string; pinned?: boolean }) =>
        api<Note>(`${path()}/notes`, { method: 'POST', json: body }),
      onSuccess: refresh,
      onError,
    }),
    updateNote: useMutation({
      mutationFn: ({ noteId, ...body }: { noteId: string; body_md?: string; pinned?: boolean }) =>
        api<Note>(`/notes/${noteId}`, { method: 'PATCH', json: body }),
      onSuccess: refresh,
      onError,
    }),
    deleteNote: useMutation({
      mutationFn: (noteId: string) => api<void>(`/notes/${noteId}`, { method: 'DELETE' }),
      onSuccess: refresh,
      onError,
    }),
    addInterview: useMutation({
      mutationFn: (body: InterviewCreate) => api<Interview>(`${path()}/interviews`, { method: 'POST', json: body }),
      onSuccess: refresh,
      onError,
    }),
    updateInterview: useMutation({
      mutationFn: ({ interviewId, ...body }: { interviewId: string; status?: Interview['status'] }) =>
        api<Interview>(`/interviews/${interviewId}`, { method: 'PATCH', json: body }),
      onSuccess: refresh,
      onError,
    }),
    upsertOffer: useMutation({
      mutationFn: (body: OfferUpsert) => api<Offer>(`${path()}/offer`, { method: 'PUT', json: body }),
      onSuccess: refresh,
      onError,
    }),
    linkContact: useMutation({
      mutationFn: (body: ContactLinkCreate) =>
        api<LinkedContact>(`${path()}/contacts`, { method: 'POST', json: body }),
      onSuccess: refresh,
      onError,
    }),
    unlinkContact: useMutation({
      mutationFn: (contactId: string) => api<void>(`${path()}/contacts/${contactId}`, { method: 'DELETE' }),
      onSuccess: refresh,
      onError,
    }),
  }
}

export function useCreateTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: TaskCreate) => api<Task>('/tasks', { method: 'POST', json: body }),
    onSuccess: (task) => invalidateWork(qc, task.application?.id),
    onError: useToastOnError(),
  })
}

/** Ticking a task updates the Pipeline and Planner caches immediately, then confirms with the server. */
export function useToggleTask() {
  const qc = useQueryClient()
  const onError = useToastOnError()
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      api<Task>(`/tasks/${id}`, { method: 'PATCH', json: { done } satisfies TaskUpdate }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: keys.pipeline })
      await qc.cancelQueries({ queryKey: keys.planner })
      const stamp = done ? new Date().toISOString() : null
      qc.setQueriesData<Pipeline>({ queryKey: keys.pipeline }, (p) =>
        p ? { ...p, upcoming: p.upcoming.map((t) => (t.id === id ? { ...t, completed_at: stamp } : t)) } : p,
      )
      qc.setQueryData<Planner>(keys.planner, (p) =>
        p
          ? {
              ...p,
              overdue: p.overdue.map((i) => (i.id === id ? { ...i, done } : i)),
              days: p.days.map((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, done } : i)) })),
            }
          : p,
      )
    },
    onError: (err) => {
      onError(err)
      invalidateWork(qc)
    },
    onSettled: (task) => {
      qc.invalidateQueries({ queryKey: keys.planner })
      if (task?.application) qc.invalidateQueries({ queryKey: keys.application(task.application.id) })
    },
  })
}

export function useDeleteTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateWork(qc),
    onError: useToastOnError(),
  })
}

export function useFinderMutations() {
  const qc = useQueryClient()
  const onError = useToastOnError()
  const refreshLeads = () => {
    qc.invalidateQueries({ queryKey: keys.leads })
    invalidateWork(qc)
  }
  return {
    importLink: useMutation({
      mutationFn: (url: string) => api<ImportResult>('/finder/import', { method: 'POST', json: { url, save: true } }),
      onSuccess: refreshLeads,
      // The Finder screen shows import errors inline.
    }),
    save: useMutation({
      mutationFn: (id: string) => api<ApplicationCard>(`/finder/leads/${id}/save`, { method: 'POST' }),
      onSuccess: refreshLeads,
      onError,
    }),
    unsave: useMutation({
      mutationFn: (id: string) => api<Lead>(`/finder/leads/${id}/unsave`, { method: 'POST' }),
      onSuccess: refreshLeads,
      onError,
    }),
    dismiss: useMutation({
      mutationFn: (id: string) => api<Lead>(`/finder/leads/${id}/dismiss`, { method: 'POST' }),
      onSuccess: refreshLeads,
      onError,
    }),
    refresh: useMutation({
      mutationFn: () => api<RefreshResult>('/finder/refresh', { method: 'POST' }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: keys.leads })
        qc.invalidateQueries({ queryKey: keys.companies })
      },
      onError,
    }),
    createCompany: useMutation({
      mutationFn: (body: CompanyCreate) => api<Company>('/companies', { method: 'POST', json: body }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: keys.companies })
        qc.invalidateQueries({ queryKey: keys.leads })
      },
      onError,
    }),
    updateCompany: useMutation({
      mutationFn: ({ id, ...body }: CompanyUpdate & { id: string }) =>
        api<Company>(`/companies/${id}`, { method: 'PATCH', json: body }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: keys.companies })
        qc.invalidateQueries({ queryKey: keys.leads })
      },
      onError,
    }),
  }
}

export function useUpdateMe() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ProfileUpdate) => api<Profile>('/me', { method: 'PATCH', json: body }),
    onSuccess: (me) => {
      qc.setQueryData(keys.me, me)
      invalidateWork(qc)
    },
    onError: useToastOnError(),
  })
}
