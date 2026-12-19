import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import FinderView from './views/FinderView.vue'
import PipelineView from './views/PipelineView.vue'
import PlannerView from './views/PlannerView.vue'
import ProfileView from './views/ProfileView.vue'

const RoleSheet = () => import('./views/RoleSheet.vue')

/** Every tab can open the role drawer over itself: /pipeline/role/:id, /planner/role/:id, … */
const roleChild = (base: string): RouteRecordRaw => ({
  path: 'role/:id',
  component: RoleSheet,
  props: (route) => ({ id: String(route.params.id), base }),
})

export const router = createRouter({
  history: createWebHistory(),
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
    { path: '/:pathMatch(.*)*', redirect: '/pipeline' },
  ],
  scrollBehavior: (_to, _from, saved) => saved ?? undefined,
})
