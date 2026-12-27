import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { flags } from '../config/flags'
import { readSupabaseConfig } from '../config/supabase'

/** Where the client keeps its session tokens. */
export const SESSION_KEY = 'pg-page.session'

const config = flags.authEnabled ? readSupabaseConfig(import.meta.env) : null

/** The app's one Supabase client, shared by sign-in and sync. Null when sign-in is off or simulated. */
export const supabase: SupabaseClient | null = config
  ? createClient(config.url, config.publishableKey, {
      // The library's default is the implicit flow, which puts tokens in the address (BE-2.1).
      auth: { flowType: 'pkce', storageKey: SESSION_KEY },
    })
  : null

/** Deletes the signed-in account, and with it all its rows (BE-5.4). */
export async function deleteAccount(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('delete_account').abortSignal(AbortSignal.timeout(30_000))
  if (error) throw new Error(`${error.code}: ${error.message}`)
}
