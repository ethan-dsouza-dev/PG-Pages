import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthGate } from './AuthGate'
import { createAuthStore } from './authStore'
import { createMockGoogleProvider, MOCK_SESSION_KEY, MOCK_USER } from './mockGoogleProvider'
import { DeleteAccountLink } from './DeleteAccountLink'
import { SignOutLink } from './SignOutLink'
import type { AuthProvider, AuthUser } from './types'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  }
}

function setup({ fail = false, storage = memoryStorage() } = {}) {
  const provider = createMockGoogleProvider({ delayMs: 0, shouldFail: () => fail, storage })
  return { store: createAuthStore(provider), storage }
}

function Page({ store }: { store: ReturnType<typeof createAuthStore> }) {
  return (
    <div>
      <p>The PG Page</p>
      <SignOutLink enabled useStore={store} />
      <DeleteAccountLink enabled useStore={store} />
    </div>
  )
}

describe('AuthGate', () => {
  it('shows the page straight away when sign-in is off', () => {
    const { store } = setup()
    render(<AuthGate enabled={false} useStore={store}><Page store={store} /></AuthGate>)
    expect(screen.getByText('The PG Page')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument()
  })

  it('signs in with Google, shows the page, then signs out back to the sign-in page', async () => {
    const user = userEvent.setup()
    const { store, storage } = setup()
    render(<AuthGate enabled useStore={store}><Page store={store} /></AuthGate>)

    expect(screen.queryByText('The PG Page')).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))

    expect(await screen.findByText('The PG Page')).toBeInTheDocument()
    expect(storage.data.has(MOCK_SESSION_KEY)).toBe(true)

    await user.click(screen.getByRole('button', { name: `Sign out (${MOCK_USER.name})` }))
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(storage.data.has(MOCK_SESSION_KEY)).toBe(false)
  })

  it('shows an error and stays on the sign-in page when sign-in fails', async () => {
    const user = userEvent.setup()
    const { store } = setup({ fail: true })
    render(<AuthGate enabled useStore={store}><Page store={store} /></AuthGate>)

    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't sign in/i)
    expect(screen.queryByText('The PG Page')).not.toBeInTheDocument()
  })

  it('restores a saved session, so a reload never shows the sign-in page', async () => {
    const { store } = setup({ storage: memoryStorage({ [MOCK_SESSION_KEY]: JSON.stringify(MOCK_USER) }) })
    render(<AuthGate enabled useStore={store}><Page store={store} /></AuthGate>)
    expect(screen.getByText('Loading your pages…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument()
    expect(await screen.findByText('The PG Page')).toBeInTheDocument()
  })
})

describe('signing out with pages to upload (BE-5.3)', () => {
  async function signedIn(beforeSignOut: () => Promise<boolean>) {
    const { store, storage } = setup({ storage: memoryStorage({ [MOCK_SESSION_KEY]: JSON.stringify(MOCK_USER) }) })
    store.setState({ beforeSignOut })
    render(<AuthGate enabled useStore={store}><Page store={store} /></AuthGate>)
    await userEvent.click(await screen.findByRole('button', { name: /sign out/i }))
    return { storage }
  }

  it('signs out once everything is uploaded', async () => {
    await signedIn(async () => true)
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
  })

  it('offers to stay when it could not upload', async () => {
    const { storage } = await signedIn(() => Promise.reject(new Error('boom')))
    await userEvent.click(await screen.findByRole('button', { name: 'Stay signed in' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('The PG Page')).toBeInTheDocument()
    expect(storage.data.has(MOCK_SESSION_KEY)).toBe(true)
  })

  it('or to sign out anyway, without trying again', async () => {
    const before = vi.fn(async () => false)
    await signedIn(before)
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out anyway' }))
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(before).toHaveBeenCalledTimes(1)
  })
})

describe('deleting the account (BE-5.4)', () => {
  async function ask(deleteOnline: () => Promise<void>) {
    const storage = memoryStorage({ [MOCK_SESSION_KEY]: JSON.stringify(MOCK_USER) })
    const store = createAuthStore({ ...createMockGoogleProvider({ storage }), deleteAccount: deleteOnline })
    const removeLocalCopy = vi.fn(async () => {})
    store.setState({ removeLocalCopy })
    render(<AuthGate enabled useStore={store}><Page store={store} /></AuthGate>)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete account' }))
    return { removeLocalCopy }
  }

  it('does nothing until confirmed', async () => {
    const deleteOnline = vi.fn(async () => {})
    await ask(deleteOnline)
    expect(screen.getByRole('alertdialog')).toHaveTextContent(MOCK_USER.email)
    expect(screen.getByRole('button', { name: 'Keep my account' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Keep my account' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(deleteOnline).not.toHaveBeenCalled()
  })

  it('deletes online, then here, then signs out', async () => {
    const { removeLocalCopy } = await ask(async () => {})
    await userEvent.click(screen.getByRole('button', { name: 'Delete forever' }))
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(removeLocalCopy).toHaveBeenCalledOnce()
  })

  it('removes nothing here when it fails, and can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const deleteOnline = vi.fn(async () => {}).mockRejectedValueOnce(new Error('offline'))
    const { removeLocalCopy } = await ask(deleteOnline)
    await userEvent.click(screen.getByRole('button', { name: 'Delete forever' }))
    expect(await screen.findByText("Your account couldn't be deleted")).toBeInTheDocument()
    expect(removeLocalCopy).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

describe('createAuthStore', () => {
  /** A provider that leaves the page to sign in, like the real one. */
  function redirecting(restore: () => Promise<AuthUser | null>) {
    let emit: (user: AuthUser | null) => void = () => {}
    const provider: AuthProvider = {
      restoreSession: restore,
      signInWithGoogle: async () => {},
      signOut: async () => {},
      deleteAccount: async () => {}, onChange: (listener) => {
        emit = listener
        return () => {}
      },
    }
    return { store: createAuthStore(provider), emit: (user: AuthUser | null) => emit(user) }
  }

  it('shows why returning from Google failed', async () => {
    const { store } = redirecting(() => Promise.reject(new Error('Sign-in was cancelled.')))
    await vi.waitFor(() => expect(store.getState()).toMatchObject({ status: 'signed-out', error: 'Sign-in was cancelled.' }))
  })

  it('stays busy while leaving for Google, and recovers if the user presses Back', async () => {
    const { store } = redirecting(async () => null)
    await vi.waitFor(() => expect(store.getState().status).toBe('signed-out'))
    await store.getState().signInWithGoogle()
    expect(store.getState().status).toBe('signing-in')
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    expect(store.getState().status).toBe('signed-out')
  })

  it('follows sign-outs from elsewhere, and ignores repeats of the same user', async () => {
    const { store, emit } = redirecting(async () => MOCK_USER)
    await vi.waitFor(() => expect(store.getState().status).toBe('signed-in'))
    const before = store.getState()
    emit({ ...MOCK_USER })
    expect(store.getState()).toBe(before)
    emit(null)
    expect(store.getState()).toMatchObject({ status: 'signed-out', user: null })
  })
})
