/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" gates the PG Page behind sign-in. See src/config/flags.ts. */
  readonly VITE_AUTH_ENABLED?: string
  /** The Supabase project for real sign-in. See src/config/supabase.ts. */
  readonly VITE_SUPABASE_URL?: string
  /** The sb_publishable_ key. Never a secret key: VITE_ values ship in the app. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
