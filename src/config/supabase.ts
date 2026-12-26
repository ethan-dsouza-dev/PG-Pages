export type SupabaseConfig = { url: string; publishableKey: string }

/** The Supabase project to use, or null when it is not configured (BE-2.5). Both values are public. */
export function readSupabaseConfig(env: Pick<ImportMetaEnv, 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_PUBLISHABLE_KEY'>): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim()
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  return url && publishableKey ? { url, publishableKey } : null
}
