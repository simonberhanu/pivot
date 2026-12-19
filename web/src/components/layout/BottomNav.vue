<script setup lang="ts">
import { CalendarCheck, Compass, Columns3, UserRound } from 'lucide-vue-next'
import { useRoute } from 'vue-router'

const route = useRoute()
const items = [
  { to: '/pipeline', label: 'Pipeline', icon: Columns3 },
  { to: '/finder', label: 'Finder', icon: Compass },
  { to: '/planner', label: 'Planner', icon: CalendarCheck },
  { to: '/profile', label: 'Profile', icon: UserRound },
]
const active = (to: string) => route.path.startsWith(to)
</script>

<template>
  <nav class="nav" aria-label="Primary">
    <RouterLink
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="item"
      :class="{ active: active(item.to) }"
      :aria-current="active(item.to) ? 'page' : undefined"
    >
      <component :is="item.icon" :size="24" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ item.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.nav {
  position: fixed;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  width: 100%;
  max-width: 480px;
  height: calc(var(--nav-h) + var(--safe-bottom));
  padding: 6px 8px var(--safe-bottom);
  background: var(--nav-bg);
  border-top: 1px solid var(--border);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  z-index: 10;
}
.item {
  height: 56px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--faint);
  font-size: 11px;
  font-weight: 500;
}
.item.active {
  color: var(--accent);
  font-weight: 600;
}
.item.active svg {
  filter: var(--logo-glow);
}
</style>
