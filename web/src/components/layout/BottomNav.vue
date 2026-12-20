<script setup lang="ts">
/* Bottom tab bar on phones; a left sidebar (logo, tabs, light/dark switch) on desktop. */
import { CalendarCheck, Columns3, Compass, Moon, Sun, UserRound } from 'lucide-vue-next'
import { useRoute } from 'vue-router'
import PivotLogo from '@/components/ui/PivotLogo.vue'
import { useIsDesktop } from '@/lib/useMedia'
import { useUi } from '@/stores/ui'

const route = useRoute()
const ui = useUi()
const isDesktop = useIsDesktop()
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
    <RouterLink v-if="isDesktop" to="/pipeline" class="brand" aria-label="Pivot home"><PivotLogo :size="30" /></RouterLink>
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
    <button v-if="isDesktop" type="button" class="item mode" @click="ui.toggleDark()">
      <component :is="ui.isDark ? Sun : Moon" :size="20" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ ui.isDark ? 'Light mode' : 'Dark mode' }}</span>
    </button>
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
  border: 0;
  background: none;
  cursor: pointer;
}
.item.active {
  color: var(--accent);
  font-weight: 600;
}
.item.active svg {
  filter: var(--logo-glow);
}

@media (min-width: 1024px) {
  .nav {
    left: 0;
    top: 0;
    bottom: 0;
    transform: none;
    width: var(--sidebar-w);
    max-width: none;
    height: auto;
    padding: 22px 14px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    border-top: 0;
    border-right: 1px solid var(--border);
  }
  .brand {
    padding: 4px 10px 26px;
  }
  .item {
    flex-direction: row;
    justify-content: flex-start;
    height: 44px;
    padding: 0 12px;
    gap: 12px;
    font-size: 15px;
    border-radius: 10px;
  }
  .item:hover {
    background: var(--surface);
    color: var(--text);
  }
  .item.active {
    background: var(--dl-bg);
  }
  .mode {
    margin-top: auto;
    font-size: 14px;
  }
}
</style>
