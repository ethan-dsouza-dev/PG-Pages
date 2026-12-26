import { create } from 'zustand'
import { flags } from '../../config/flags'
import { readSupabaseConfig } from '../../config/supabase'
import { createMockGoogleProvider } from './mockGoogleProvider'
import { connectSupabaseProvider } from './supabaseProvider'
import type { AuthProvider, AuthUser } from './types'

/** `restoring` until the saved session has been read (BE-2.3). */
export type AuthStatus = 'restoring' | 'signed-out' | 'signing-in' | 'signed-in'

type AuthState = {
  status: AuthStatus
  user: AuthUser | null
  error: string | null
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Sign-in failed. Please try again.')
const sameUser = (a: AuthUser | null, b: AuthUser) => a?.id === b.id && a.name === b.name && a.email === b.email

/** Builds an auth store around a provider. Tests pass their own provider. */
export function createAuthStore(provider: AuthProvider) {
  const store = create<AuthState>()((set, get) => ({
    status: 'restoring',
    user: null,
    error: null,
    signInWithGoogle: async () => {
      if (get().status !== 'signed-out') return
      set({ status: 'signing-in', error: null })
      try {
        // Stays 'signing-in' while the browser leaves for Google.
        await provider.signInWithGoogle()
      } catch (e) {
        set({ status: 'signed-out', user: null, error: messageOf(e) })
      }
    },
    signOut: async () => {
      await provider.signOut()
      set({ status: 'signed-out', user: null, error: null })
    },
  }))

  const show = (user: AuthUser | null) => {
    if (!user) store.setState({ status: 'signed-out', user: null })
    else if (store.getState().status !== 'signed-in' || !sameUser(store.getState().user, user)) {
      store.setState({ status: 'signed-in', user, error: null })
    }
  }

  provider.onChange(show)
  provider.restoreSession().then(
    (user) => {
      // onChange may have answered first, with something newer.
      if (store.getState().status === 'restoring') show(user)
    },
    (e) => {
      if (store.getState().status === 'restoring') store.setState({ status: 'signed-out', user: null, error: messageOf(e) })
    },
  )

  // Pressing Back on Google's page can bring this page back exactly as it was left.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && store.getState().status === 'signing-in') store.setState({ status: 'signed-out' })
  })

  return store
}

export type AuthStore = ReturnType<typeof createAuthStore>

const supabase = flags.authEnabled ? readSupabaseConfig(import.meta.env) : null

/** True when sign-in is simulated. The build check keeps this out of deployed builds (BE-2.5). */
export const isMockAuth = supabase === null

export const useAuthStore = createAuthStore(supabase ? connectSupabaseProvider(supabase) : createMockGoogleProvider())
