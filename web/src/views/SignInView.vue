<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query'
import { computed, reactive, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ApiError } from '@/api/client'
import PivotLogo from '@/components/ui/PivotLogo.vue'
import { useSession } from '@/stores/session'

const session = useSession()
const queryClient = useQueryClient()
const router = useRouter()
const route = useRoute()
const mode = ref<'in' | 'up'>('in')
const form = reactive({ name: '', email: '', password: '' })
const busy = ref(false)
const error = ref<string | null>(null)
const signupOpen = computed(() => session.config?.signup_open ?? true)

async function submit() {
  busy.value = true
  error.value = null
  try {
    if (mode.value === 'up') await session.signUp(form.email.trim(), form.password, form.name.trim())
    else await session.signIn(form.email.trim(), form.password)
    queryClient.clear()
    const next = typeof route.query.next === 'string' && route.query.next.startsWith('/') ? route.query.next : '/pipeline'
    router.replace(next)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Something went wrong. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="wrap">
    <div class="brand">
      <PivotLogo :size="44" />
      <p class="tagline muted">Track every application. Find the next one. Plan the week.</p>
    </div>

    <form class="card form" @submit.prevent="submit">
      <h1 class="title">{{ mode === 'in' ? 'Sign in' : 'Create your account' }}</h1>
      <label v-if="mode === 'up'" class="field">
        <span>Name</span>
        <input v-model="form.name" class="input" autocomplete="name" maxlength="80" />
      </label>
      <label class="field">
        <span>Email</span>
        <input v-model="form.email" class="input" type="email" autocomplete="email" required />
      </label>
      <label class="field">
        <span>Password</span>
        <input
          v-model="form.password"
          class="input"
          type="password"
          :autocomplete="mode === 'in' ? 'current-password' : 'new-password'"
          minlength="8"
          required
        />
      </label>
      <p v-if="mode === 'up'" class="hint faint">At least 8 characters.</p>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary" :disabled="busy">
        {{ busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account' }}
      </button>
    </form>

    <p v-if="signupOpen" class="switch muted">
      {{ mode === 'in' ? 'New to Pivot?' : 'Already have an account?' }}
      <button type="button" class="btn btn-ghost" @click="(mode = mode === 'in' ? 'up' : 'in'), (error = null)">
        {{ mode === 'in' ? 'Create an account' : 'Sign in' }}
      </button>
    </p>
  </main>
</template>

<style scoped>
.wrap {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24px;
  padding: 32px 20px calc(32px + var(--safe-bottom));
}
.brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  text-align: center;
}
.brand :deep(.word) {
  font-size: 40px;
}
.tagline {
  font-size: 15px;
  line-height: 1.5;
  max-width: 280px;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
}
.title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.hint {
  font-size: 12.5px;
  margin-top: -6px;
}
.switch {
  text-align: center;
  font-size: 14px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 4px;
}
</style>
