import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import FinderView from './views/FinderView.vue'
import PipelineView from './views/PipelineView.vue'
import PlannerView from './views/PlannerView.vue'
import ProfileView from './views/ProfileView.vue'
import SignInView from './views/SignInView.vue'
import { useSession } from './stores/session'

const RoleSheet = () => import('./views/RoleSheet.vue')

/** Every tab can open the role drawer over itself: /pipeline/role/:id, /planner/role/:id, … */
const roleChild = (base: string): RouteRecordRaw => ({
  path: 'role/:id',
  component: RoleSheet,
  props: (route) => ({ id: String(route.params.id), base }),
})

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/pipeline' },
    {
      path: '/pipeline',
      component: PipelineView,
      children: [roleChild('/pipeline'), { path: 'new', component: () => import('./views/NewRoleSheet.vue') }],
    },
    { path: '/finder', component: FinderView, children: [roleChild('/finder')] },
    { path: '/planner', component: PlannerView, children: [roleChild('/planner')] },
    { path: '/profile', component: ProfileView },
    { path: '/sign-in', component: SignInView, meta: { public: true } },
    { path: '/:pathMatch(.*)*', redirect: '/pipeline' },
  ],
  scrollBehavior: (_to, _from, saved) => saved ?? undefined,
})

/** Signed-out visitors go to /sign-in (unless the API runs in single-user demo mode). */
router.beforeEach(async (to) => {
  const session = useSession()
  try {
    await session.loadConfig()
  } catch {
    return true // API unreachable: let the screen show its own error
  }
  if (to.meta.public) return session.needsSignIn || session.config?.mode === 'demo' ? true : '/pipeline'
  if (session.needsSignIn) return { path: '/sign-in', query: to.fullPath !== '/pipeline' ? { next: to.fullPath } : {} }
  return true
})
