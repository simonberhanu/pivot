<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query'
import { Check, LogOut, Monitor, Moon, Sun } from 'lucide-vue-next'
import { computed, reactive, watch } from 'vue'
import { useMe, usePipeline, useUpdateMe } from '@/api/queries'
import PivotLogo from '@/components/ui/PivotLogo.vue'
import { OPEN_STAGES, STAGE_LABEL } from '@/lib/stages'
import { useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { APPEARANCES, DARK_STYLES, type DarkStyle, useUi } from '@/stores/ui'

const ui = useUi()
const session = useSession()
const router = useRouter()
const queryClient = useQueryClient()

async function signOut() {
  await session.signOut()
  queryClient.clear()
  router.replace('/sign-in')
}
const me = useMe()
const update = useUpdateMe()
const pipeline = usePipeline(null)

const zones = computed(() => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC']))
const form = reactive({ display_name: '', headline: '', timezone: 'UTC', follow_up_days: 7 })
watch(
  () => me.data.value,
  (p) => {
    if (p) Object.assign(form, { display_name: p.display_name ?? '', headline: p.headline ?? '', timezone: p.timezone, follow_up_days: p.follow_up_days })
  },
  { immediate: true },
)

const APPEARANCE_ICON = { system: Monitor, dark: Moon, light: Sun }

function pickStyle(s: DarkStyle) {
  ui.style = s
  if (ui.appearance === 'light') ui.appearance = 'dark' // picking a dark style means you want to see it
  update.mutate({ theme: s })
}

async function save() {
  try {
    await update.mutateAsync({ ...form, display_name: form.display_name || null, headline: form.headline || null })
    ui.toast('Profile saved')
  } catch {
    /* toast shown */
  }
}
</script>

<template>
  <div>
    <header class="screen-header">
      <h1 class="screen-title">Profile</h1>
    </header>

    <main class="stack profile">
      <section class="card stats" aria-label="Your pipeline">
        <div v-for="s in OPEN_STAGES" :key="s" class="stat" :class="`stage-${s}`">
          <span class="v mono">{{ pipeline.data.value?.counts[s] ?? '–' }}</span>
          <span class="l">{{ STAGE_LABEL[s] }}</span>
        </div>
      </section>

      <section class="card" aria-labelledby="appearance-title">
        <h2 id="appearance-title" class="card-title">Appearance</h2>
        <div class="segmented" role="group" aria-label="Appearance">
          <button
            v-for="a in APPEARANCES"
            :key="a.id"
            type="button"
            :aria-pressed="ui.appearance === a.id"
            @click="ui.appearance = a.id"
          >
            <component :is="APPEARANCE_ICON[a.id]" :size="16" aria-hidden="true" />{{ a.label }}
          </button>
        </div>
        <p class="hint muted">
          {{ ui.appearance === 'system' ? `Following your device: ${ui.isDark ? 'dark' : 'light'} right now.` : `Always ${ui.appearance}.` }}
        </p>

        <h3 class="sub-title">Dark style</h3>
        <div class="themes">
          <button
            v-for="t in DARK_STYLES"
            :key="t.id"
            type="button"
            class="theme"
            :aria-pressed="ui.style === t.id"
            @click="pickStyle(t.id)"
          >
            <span class="preview" :data-theme="t.id">
              <PivotLogo :size="22" :wordmark="false" />
              <span class="sw"><span v-for="c in t.swatches" :key="c" :style="{ background: c }" /></span>
            </span>
            <span class="name">{{ t.name }}<Check v-if="ui.style === t.id" :size="14" aria-hidden="true" /></span>
            <span class="note">{{ t.note }}</span>
          </button>
        </div>
      </section>

      <form class="card form" aria-labelledby="you-title" @submit.prevent="save">
        <h2 id="you-title" class="card-title">You</h2>
        <label class="field"><span>Name</span><input v-model="form.display_name" class="input" maxlength="120" /></label>
        <label class="field"><span>Headline</span><input v-model="form.headline" class="input" maxlength="200" placeholder="What you're looking for" /></label>
        <div class="form-grid">
          <label class="field">
            <span>Time zone</span>
            <select v-model="form.timezone" class="input">
              <option v-for="z in zones" :key="z" :value="z">{{ z }}</option>
            </select>
          </label>
          <label class="field">
            <span>Follow up after (days)</span>
            <input v-model.number="form.follow_up_days" class="input mono" type="number" min="1" max="60" />
          </label>
        </div>
        <button type="submit" class="btn btn-primary" :disabled="update.isPending.value">Save</button>
      </form>

      <section v-if="session.config?.mode === 'neon'" class="card account" aria-labelledby="account-title">
        <div>
          <h2 id="account-title" class="card-title">Account</h2>
          <p class="muted email">{{ session.user?.email }}</p>
        </div>
        <button type="button" class="btn" @click="signOut"><LogOut :size="16" aria-hidden="true" />Sign out</button>
      </section>

      <p class="foot meta faint">PIVOT 0.1 · MVP</p>
    </main>
  </div>
</template>

<style scoped>
@media (min-width: 1024px) {
  .profile {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    max-width: 1100px;
    gap: 16px;
  }
  .profile > :first-child,
  .profile > .foot {
    grid-column: 1 / -1;
  }
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 0;
}
.v {
  font-size: 22px;
  font-weight: 600;
  color: var(--s-tx);
}
.l {
  font-size: 12px;
  color: var(--muted);
}
.segmented {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.segmented button {
  min-height: 40px;
  border: 0;
  border-radius: 9px;
  background: none;
  color: var(--muted);
  font-size: 14px;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
}
.segmented button[aria-pressed='true'] {
  background: var(--surface-2);
  color: var(--text);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.hint {
  margin-top: 8px;
  font-size: 13px;
}
.sub-title {
  margin-top: 18px;
  font-size: 14px;
  font-weight: 600;
}
.themes {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.theme {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 8px;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: none;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.theme[aria-pressed='true'] {
  border-color: var(--accent);
  box-shadow: var(--btn-glow);
}
.preview {
  width: 100%;
  height: 56px;
  border-radius: 10px;
  background: var(--bg);
  border: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
}
.sw {
  display: flex;
  gap: 4px;
}
.sw span {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.name {
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}
.note {
  font-size: 12px;
  color: var(--muted);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.account {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.email {
  font-size: 14px;
  margin-top: 2px;
  word-break: break-all;
}
.foot {
  text-align: center;
  font-size: 11px;
}
</style>
