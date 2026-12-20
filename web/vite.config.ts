import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // GitHub Pages serves the app from /pivot/; set VITE_BASE=/pivot/ for that build.
  base: process.env.VITE_BASE ?? '/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@api': fileURLToPath(new URL('../api/src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // During development the API runs on :8000 (see api/README.md).
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: { environment: 'jsdom' },
})
