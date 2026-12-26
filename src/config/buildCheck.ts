import { parseBooleanFlag } from './parseFlag.ts'

type BuildEnv = {
  VITE_AUTH_ENABLED?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Set by Vercel: 'production', 'preview' or 'development'. */
  VERCEL_ENV?: string
}

/**
 * Why this build must not be deployed, or null if it may. Run by vite.config.ts
 * on every build (specs/backend-functionality.md BE-2.5, BE-2.7).
 */
export function buildProblem(env: BuildEnv): string | null {
  const authEnabled = parseBooleanFlag(env.VITE_AUTH_ENABLED, false)
  const url = env.VITE_SUPABASE_URL?.trim() ?? ''
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''

  // VITE_ values are readable by anyone who opens the app. Checked even with sign-in off.
  if (key && !key.startsWith('sb_publishable_')) {
    return 'VITE_SUPABASE_PUBLISHABLE_KEY must be the key starting with sb_publishable_. Any other key could expose the database.'
  }
  if (env.VERCEL_ENV === 'production' && !authEnabled) {
    return 'The live site requires sign-in. Set VITE_AUTH_ENABLED=true for Production in Vercel.'
  }
  if (authEnabled && !(url && key)) {
    return 'VITE_AUTH_ENABLED is on, but VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY is missing, so the build would ship the simulated sign-in, which lets anyone in.'
  }
  if (authEnabled && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) {
    return 'VITE_SUPABASE_URL must look like https://<project>.supabase.co, with nothing after it. The security headers in vercel.json allow no other address.'
  }
  return null
}
