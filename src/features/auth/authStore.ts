import { create } from 'zustand'
import { deleteAccount, supabase } from '../../data/supabaseClient'
import { createMockGoogleProvider } from './mockGoogleProvider'
import { createSupabaseProvider } from './supabaseProvider'
import type { AuthProvider, AuthUser } from './types'

/** `restoring` until the saved session has been read (BE-2.3). */
export type AuthStatus = 'restoring' | 'signed-out' | 'signing-in' | 'signed-in'

type AuthState = {
  status: AuthStatus
  user: AuthUser | null
  error: string | null
  /** 'saving' while pages upload before signing out; 'stuck' when they couldn't (BE-5.3). */
  leaving: 'no' | 'saving' | 'stuck'
  /** Set by the app: uploads and clears this browser's copy. False when something couldn't be uploaded. */
  beforeSignOut: (() => Promise<boolean>) | null
  signInWithGoogle: () => Promise<void>
  /** `anyway` leaves pages that couldn't be uploaded in this browser, for this account's next sign-in. */
  signOut: (options?: { anyway?: boolean }) => Promise<void>
  staySignedIn: () => void
  /** Set by the app: removes this browser's copy of the account's pages, uploaded or not. */
  removeLocalCopy: (() => Promise<void>) | null
  /** Deletes the account and all its pages, then signs out (BE-5.4). False, with nothing removed here, if that failed. */
  deleteAccount: () => Promise<boolean>
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Sign-in failed. Please try again.')
const sameUser = (a: AuthUser | null, b: AuthUser) => a?.id === b.id && a.name === b.name && a.email === b.email

/** Builds an auth store around a provider. Tests pass their own provider. */
export function createAuthStore(provider: AuthProvider) {
  const store = create<AuthState>()((set, get) => ({
    status: 'restoring',
    user: null,
    error: null,
    leaving: 'no',
    beforeSignOut: null,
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
    signOut: async ({ anyway = false } = {}) => {
      const { leaving, beforeSignOut } = get()
      if (leaving === 'saving') return
      if (beforeSignOut && !anyway) {
        set({ leaving: 'saving' })
        const uploaded = await beforeSignOut().catch(() => false)
        if (!uploaded) {
          // The session may have ended meanwhile, which has its own way out.
          set({ leaving: get().status === 'signed-in' ? 'stuck' : 'no' })
          return
        }
      }
      await provider.signOut()
      set({ status: 'signed-out', user: null, error: null, leaving: 'no' })
    },
    staySignedIn: () => set({ leaving: 'no' }),
    removeLocalCopy: null,
    deleteAccount: async () => {
      try {
        await provider.deleteAccount()
      } catch (e) {
        console.error('[auth] Could not delete the account', e)
        return false
      }
      // Online first: if that fails, the user still has everything.
      await get().removeLocalCopy?.().catch((e) => console.error("[auth] Could not remove this browser's copy", e))
      await provider.signOut()
      set({ status: 'signed-out', user: null, error: null, leaving: 'no' })
      return true
    },
  }))

  const show = (user: AuthUser | null) => {
    if (!user) store.setState({ status: 'signed-out', user: null, leaving: 'no' })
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

const createProvider = (client: typeof supabase) =>
  client ? createSupabaseProvider({ auth: client.auth, deleteUser: () => deleteAccount(client) }) : createMockGoogleProvider()

/** True when sign-in is simulated. The build check keeps this out of deployed builds (BE-2.5). */
export const isMockAuth = supabase === null

export const useAuthStore = createAuthStore(createProvider(supabase))
