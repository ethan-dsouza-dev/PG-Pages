import { parseBooleanFlag } from './parseFlag'

/**
 * Feature flags, read from Vite env vars at build time.
 *
 * Toggle in `.env.local` (git-ignored), then restart `npm run dev`:
 *   VITE_AUTH_ENABLED=true   # require Google sign-in before the PG Page (LP-2.5, LP-2.6)
 *   VITE_AUTH_ENABLED=false  # skip sign-in; the PG Page is usable signed-out (default)
 */

export const flags = {
  /** When true, the landing page is gated behind sign-in. Off by default for local work; the live site has it on (BE-2.7). */
  authEnabled: parseBooleanFlag(import.meta.env.VITE_AUTH_ENABLED, false),
} as const
