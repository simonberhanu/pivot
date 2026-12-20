import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './styles/tokens.css'
import './styles/base.css'

import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { setTokenProvider, setUnauthorizedHandler } from './api/client'
import App from './App.vue'
import { router } from './router'
import { useSession } from './stores/session'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true } },
})

const pinia = createPinia()
const app = createApp(App).use(pinia)
const session = useSession(pinia)
setTokenProvider(() => session.token)
setUnauthorizedHandler(() => {
  session.clear()
  queryClient.clear()
  router.replace('/sign-in')
})
app.use(router).use(VueQueryPlugin, { queryClient }).mount('#app')
