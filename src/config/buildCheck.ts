import { parseBooleanFlag } from './parseFlag.ts'

type BuildEnv = {
  VITE_AUTH_ENABLED?: string
  /** Set by Vercel: 'production', 'preview' or 'development'. */
  VERCEL_ENV?: string
}

/**
 * Why this build must not be deployed, or null if it may. Run by vite.config.ts
 * on every build (specs/backend-functionality.md BE-2.5, BE-2.7).
 */
export function buildProblem(env: BuildEnv): string | null {
  const authEnabled = parseBooleanFlag(env.VITE_AUTH_ENABLED, false)

  if (env.VERCEL_ENV === 'production' && !authEnabled) {
    return 'The live site requires sign-in. Set VITE_AUTH_ENABLED=true for Production in Vercel.'
  }
  // TODO(BE phase 2): once the Supabase provider exists, fail only when its env vars are missing.
  if (authEnabled) {
    return 'VITE_AUTH_ENABLED is on, but only the test sign-in exists, which lets anyone in. Real sign-in must be built first.'
  }
  return null
}
