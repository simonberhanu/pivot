/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the API, e.g. https://api.example.com/api. Defaults to /api (proxied in dev). */
  readonly VITE_API_URL?: string
}
