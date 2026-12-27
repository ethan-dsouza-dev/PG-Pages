import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_KEY } from '../../data/supabaseClient'
import { createSupabaseProvider, LAST_USER_KEY } from './supabaseProvider'

const USER = { id: 'u1', email: 'ada@example.com', user_metadata: { full_name: 'Ada Example' } }
const ADA = { id: 'u1', name: 'Ada Example', email: 'ada@example.com' }
const SESSION = { data: { session: { user: USER } }, error: null }
const NO_SESSION = { data: { session: null }, error: null }
const failure = (name: string) => ({ data: { session: null }, error: Object.assign(new Error(name), { name }) })

function setup(overrides: Record<string, unknown> = {}) {
  let emit: (event: string, session: unknown) => void = () => {}
  const auth = {
    initialize: vi.fn(async () => ({ error: null })),
    getSession: vi.fn(async (): Promise<unknown> => NO_SESSION),
    signInWithOAuth: vi.fn(async (): Promise<unknown> => ({ data: {}, error: null })),
    signOut: vi.fn(async (): Promise<unknown> => ({ error: null })),
    onAuthStateChange: vi.fn((callback: typeof emit) => {
      emit = callback
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    ...overrides,
  }
  const provider = createSupabaseProvider({ deleteUser: async () => {}, auth: auth as never, patienceMs: 5 })
  return { provider, auth, emit: (event: string, session: unknown = null) => emit(event, session) }
}

const never = () => new Promise<never>(() => {})
const rememberAda = () => localStorage.setItem(LAST_USER_KEY, JSON.stringify(ADA))

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(() => vi.restoreAllMocks())

describe('restoring a session', () => {
  it('gives the signed-in user', async () => {
    const { provider } = setup({ getSession: async () => SESSION })
    expect(await provider.restoreSession()).toEqual(ADA)
  })

  it('falls back to the email when Google gives no name', async () => {
    const { provider } = setup({ getSession: async () => ({ data: { session: { user: { ...USER, user_metadata: {} } } }, error: null }) })
    expect(await provider.restoreSession()).toMatchObject({ name: 'ada@example.com' })
  })

  it('keeps the last user when Supabase cannot be reached (BE-2.4)', async () => {
    rememberAda()
    expect(await setup({ getSession: async () => failure('AuthRetryableFetchError') }).provider.restoreSession()).toEqual(ADA)
    expect(await setup({ getSession: never }).provider.restoreSession()).toEqual(ADA)
  })

  it('is signed out when there is no session, or Supabase rejects it', async () => {
    for (const result of [NO_SESSION, failure('AuthApiError')]) {
      rememberAda()
      expect(await setup({ getSession: async () => result }).provider.restoreSession()).toBeNull()
      expect(localStorage.getItem(LAST_USER_KEY)).toBeNull()
    }
  })
})

describe('returning from Google', () => {
  it('finishes the sign-in and cleans the address, keeping other parameters', async () => {
    window.history.replaceState(null, '', '/?keep=1&code=abc')
    const { provider } = setup({ getSession: async () => SESSION })
    expect(await provider.restoreSession()).toEqual(ADA)
    expect(window.location.search).toBe('?keep=1')
  })

  it('says so when the user cancelled', async () => {
    window.history.replaceState(null, '', '/?error=access_denied&error_description=x#error=access_denied')
    await expect(setup().provider.restoreSession()).rejects.toThrow('Sign-in was cancelled.')
    expect(window.location.href).not.toContain('error')
  })

  it('shows a general message for any other failure, not the raw one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    window.history.replaceState(null, '', '/?code=stale')
    const { provider } = setup({ initialize: async () => ({ error: new Error('internal detail') }) })
    await expect(provider.restoreSession()).rejects.toThrow("Couldn't sign in with Google. Please try again.")
  })
})

describe('signing in and out', () => {
  it('asks Google to show the account picker and comes back to this site', async () => {
    const { provider, auth } = setup()
    await provider.signInWithGoogle()
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/`, queryParams: { prompt: 'select_account' } },
    })
  })

  it('signs out this device, even when Supabase never answers', async () => {
    rememberAda()
    localStorage.setItem(SESSION_KEY, '{}')
    const signOut = vi.fn(never)
    await setup({ signOut }).provider.signOut()
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(localStorage.length).toBe(0)
  })

  it('reports changes, but not a missing first session', () => {
    const { provider, emit } = setup()
    const listener = vi.fn()
    provider.onChange(listener)
    emit('INITIAL_SESSION')
    expect(listener).not.toHaveBeenCalled()
    emit('SIGNED_IN', SESSION.data.session)
    expect(listener).toHaveBeenLastCalledWith(ADA)
    emit('SIGNED_OUT')
    expect(listener).toHaveBeenLastCalledWith(null)
  })
})
