import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { SupabaseConfig } from '../../config/supabase'
import type { AuthProvider, AuthUser } from './types'

/** Where the Supabase client keeps its session tokens. */
export const SESSION_KEY = 'pg-page.session'
/** Who was last signed in, so the app opens while Supabase can't be reached (BE-2.4). */
export const LAST_USER_KEY = 'pg-page.last-user'
/** The client retries for up to 30 s when offline; nobody should wait that long to see their page. */
const PATIENCE_MS = 3000

const FAILED = "Couldn't sign in with Google. Please try again."
const CANCELLED = 'Sign-in was cancelled.'
/** What Supabase adds to the address when returning from Google. */
const CALLBACK_PARAMS = ['code', 'error', 'error_code', 'error_description']

type Auth = Pick<SupabaseClient['auth'], 'initialize' | 'getSession' | 'signInWithOAuth' | 'signOut' | 'onAuthStateChange'>

type Options = {
  auth: Auth
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  patienceMs?: number
}

function toAuthUser(user: User): AuthUser {
  const text = (key: string) => {
    const value: unknown = user.user_metadata?.[key]
    return typeof value === 'string' ? value.trim() : ''
  }
  const email = user.email ?? ''
  return { id: user.id, name: text('full_name') || text('name') || email, email }
}

/** Reads the callback parameters from the address, which may be in the query, the hash or both. */
function readCallback() {
  const { search, hash } = window.location
  const query = new URLSearchParams(search)
  const fragment = new URLSearchParams(hash.slice(1))
  const get = (key: string) => query.get(key) ?? fragment.get(key)
  return { returning: CALLBACK_PARAMS.some((key) => get(key) !== null), error: get('error') }
}

/** Takes the callback parameters out of the address, so a reload doesn't repeat them. */
function clearCallback() {
  const url = new URL(window.location.href)
  CALLBACK_PARAMS.forEach((key) => url.searchParams.delete(key))
  url.hash = ''
  window.history.replaceState(window.history.state, '', url)
}

const after = (ms: number) => new Promise<'late'>((resolve) => setTimeout(() => resolve('late'), ms))

/** Google sign-in through Supabase Auth (BE-2). */
export function createSupabaseProvider({ auth, storage = window.localStorage, patienceMs = PATIENCE_MS }: Options): AuthProvider {
  const remember = (user: AuthUser) => {
    try {
      storage.setItem(LAST_USER_KEY, JSON.stringify(user))
    } catch {
      // Storage blocked: only opening the app offline is lost.
    }
  }
  const forget = (key: string) => {
    try {
      storage.removeItem(key)
    } catch {
      // Storage blocked, so nothing was kept.
    }
  }
  const lastUser = (): AuthUser | null => {
    try {
      const user = JSON.parse(storage.getItem(LAST_USER_KEY) ?? 'null') as Partial<AuthUser> | null
      return typeof user?.id === 'string' && typeof user.name === 'string' && typeof user.email === 'string' ? (user as AuthUser) : null
    } catch {
      return null
    }
  }
  const signedIn = (user: User): AuthUser => {
    const authUser = toAuthUser(user)
    remember(authUser)
    return authUser
  }

  const finishSignIn = async (googleError: string | null): Promise<AuthUser> => {
    // The client swaps the code in the address for a session while it initializes.
    const { error } = await auth.initialize()
    const { data } = await auth.getSession()
    clearCallback()
    if (data.session) return signedIn(data.session.user)
    if (error) console.error('[auth] Sign-in failed', error)
    throw new Error(googleError === 'access_denied' ? CANCELLED : FAILED)
  }

  return {
    async restoreSession() {
      const callback = readCallback()
      if (callback.returning) return finishSignIn(callback.error)

      const result = await Promise.race([auth.getSession(), after(patienceMs)])
      // BE-2.4: not reachable is not signed out. If Supabase later rejects the session, onChange says so.
      if (result === 'late') return lastUser()
      if (result.data.session) return signedIn(result.data.session.user)
      if (result.error?.name === 'AuthRetryableFetchError') return lastUser()
      forget(LAST_USER_KEY)
      return null
    },

    async signInWithGoogle() {
      const { error } = await auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
          // Lets the next person on a shared computer pick their own account.
          queryParams: { prompt: 'select_account' },
        },
      })
      if (error) {
        console.error('[auth] Sign-in could not start', error)
        throw new Error(FAILED)
      }
    },

    async signOut() {
      forget(LAST_USER_KEY)
      // This device only. Offline, the client may still be retrying, so don't wait for it...
      await Promise.race([auth.signOut({ scope: 'local' }).catch(() => {}), after(patienceMs)])
      // ...and make sure the tokens are gone from this browser either way.
      forget(SESSION_KEY)
    },

    onChange(listener) {
      const { data } = auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          forget(LAST_USER_KEY)
          listener(null)
        } else if (session) {
          listener(signedIn(session.user))
        }
        // INITIAL_SESSION without a session is left to restoreSession, which knows about being offline.
      })
      return () => data.subscription.unsubscribe()
    },
  }
}

export function connectSupabaseProvider({ url, publishableKey }: SupabaseConfig): AuthProvider {
  const client = createClient(url, publishableKey, {
    // The library's default is the implicit flow, which puts tokens in the address (BE-2.1).
    auth: { flowType: 'pkce', storageKey: SESSION_KEY },
  })
  return createSupabaseProvider({ auth: client.auth })
}
