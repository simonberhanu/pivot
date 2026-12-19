<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { computed, reactive, watch } from 'vue'
import { useMe, usePipeline, useUpdateMe } from '@/api/queries'
import type { Theme } from '@/api/types'
import PivotLogo from '@/components/ui/PivotLogo.vue'
import { OPEN_STAGES, STAGE_LABEL } from '@/lib/stages'
import { THEMES, useUi } from '@/stores/ui'

const ui = useUi()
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

function pickTheme(t: Theme) {
  ui.theme = t
  update.mutate({ theme: t })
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

    <main class="stack">
      <section class="card stats" aria-label="Your pipeline">
        <div v-for="s in OPEN_STAGES" :key="s" class="stat" :class="`stage-${s}`">
          <span class="v mono">{{ pipeline.data.value?.counts[s] ?? '–' }}</span>
          <span class="l">{{ STAGE_LABEL[s] }}</span>
        </div>
      </section>

      <section class="card" aria-labelledby="theme-title">
        <h2 id="theme-title" class="card-title">Theme</h2>
        <div class="themes">
          <button
            v-for="t in THEMES"
            :key="t.id"
            type="button"
            class="theme"
            :aria-pressed="ui.theme === t.id"
            @click="pickTheme(t.id)"
          >
            <span class="preview" :data-theme="t.id">
              <PivotLogo :size="22" :wordmark="false" />
              <span class="sw"><span v-for="c in t.swatches" :key="c" :style="{ background: c }" /></span>
            </span>
            <span class="name">{{ t.name }}<Check v-if="ui.theme === t.id" :size="14" aria-hidden="true" /></span>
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

      <p class="foot meta faint">PIVOT 0.1 · MVP</p>
    </main>
  </div>
</template>

<style scoped>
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
.foot {
  text-align: center;
  font-size: 11px;
}
</style>
