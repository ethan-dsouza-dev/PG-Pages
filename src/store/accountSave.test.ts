import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { create } from 'zustand'
import { createDexieRepository } from '../data/persistence/dexieRepository'
import { createMemoryRepository } from '../data/persistence/memoryRepository'
import { createFakeServer } from '../data/sync/fakeRemote'
import { createSync } from '../data/sync/syncEngine'
import { activePage } from '../domain/pages'
import { startAccountSave } from './accountSave'
import { startLocalSave, useLocalSaveStore } from './localSave'
import { usePGPageStore } from './pgPageStore'

type Repository = ReturnType<typeof createMemoryRepository>

function setup(signedIn: string | null = null) {
  const auth = create<{ user: { id: string } | null }>()(() => ({ user: signedIn ? { id: signedIn } : null }))
  const databases = new Map<string, Repository>()
  const database = (id: string) => {
    const repository = databases.get(id) ?? createMemoryRepository()
    databases.set(id, repository)
    return repository
  }
  const accounts = startAccountSave({
    auth,
    open: (id) => ({ repository: database(id) }),
    start: (repository) => startLocalSave({ repository, requestPersist: async () => {} }),
  })
  running = accounts
  const signIn = async (id: string | null) => {
    auth.setState({ user: id ? { id } : null })
    await accounts.settled()
  }
  return { auth, accounts, database, databases, signIn }
}

let running: { stop: () => void } | null = null
const names = (repository: Repository) => repository.stored().pages.map((p) => p.page.name)
const shownName = () => activePage(usePGPageStore.getState()).name
const rename = (name: string) => usePGPageStore.getState().renamePage(name)

beforeEach(() => {
  usePGPageStore.setState(usePGPageStore.getInitialState(), true)
  useLocalSaveStore.setState({ status: 'loading', saveFailed: false, unavailable: false })
})
afterEach(() => {
  running?.stop()
})

describe('startAccountSave (BE-5.1)', () => {
  it('opens nothing until someone is signed in', async () => {
    const { accounts, databases } = setup()
    await accounts.settled()
    expect(databases.size).toBe(0)
    expect(useLocalSaveStore.getState().status).toBe('loading')
  })

  it('keeps an account’s pages through sign-out, including an unsaved last change', async () => {
    const { database, signIn } = setup()
    await signIn('ada')
    rename('Ada’s plan')
    await signIn(null)
    expect(names(database('ada'))).toEqual(['Ada’s plan'])
    expect(shownName()).not.toBe('Ada’s plan')
    expect(useLocalSaveStore.getState().status).toBe('loading')

    await signIn('ada')
    expect(shownName()).toBe('Ada’s plan')
  })

  it('never shows or saves one account’s pages to another', async () => {
    const { auth, accounts, database, signIn } = setup()
    await signIn('ada')
    rename('Ada’s plan')
    const adaPage = usePGPageStore.getState().activePageId

    auth.setState({ user: { id: 'bob' } })
    // Straight away, before anything has been saved or loaded.
    expect(useLocalSaveStore.getState().status).toBe('loading')
    await accounts.settled()

    expect(shownName()).not.toBe('Ada’s plan')
    rename('Bob’s plan')
    await signIn(null)
    expect(names(database('ada'))).toEqual(['Ada’s plan'])
    expect(names(database('bob'))).toEqual(['Bob’s plan'])
    expect(database('bob').stored().pages.map((p) => p.id)).not.toContain(adaPage)
  })

  it('writes nothing to an account that is left before it loaded', async () => {
    const { auth, accounts, databases } = setup('ada')
    auth.setState({ user: { id: 'bob' } })
    auth.setState({ user: null })
    await accounts.settled()
    for (const repository of databases.values()) expect(repository.saves).toEqual([])
    expect(useLocalSaveStore.getState().status).toBe('loading')
  })

  it('clears a storage problem when the account changes', async () => {
    const { database, signIn } = setup()
    database('ada').failLoad = true
    await signIn('ada')
    expect(useLocalSaveStore.getState().unavailable).toBe(true)
    await signIn('bob')
    expect(useLocalSaveStore.getState()).toMatchObject({ status: 'ready', unavailable: false })
  })
})

describe('with an online account', () => {
  let count = 0

  /** A browser whose accounts sync with `server`. Databases outlive sign-out, as in a real browser. */
  function browser(server = createFakeServer()) {
    const id = `account-test-${++count}`
    const auth = create<{ user: { id: string } | null }>()(() => ({ user: null }))
    const accounts = startAccountSave({
      auth,
      open: (userId, onStatus) => {
        const store = createDexieRepository(`${id}-${userId}`)
        return { repository: store, online: { store, sync: createSync({ store, remote: server.remote, onStatus }) } }
      },
      start: (repository) => startLocalSave({ repository, requestPersist: async () => {} }),
      uploadPatienceMs: 500,
    })
    running = accounts
    const signIn = async (userId: string | null) => {
      auth.setState({ user: userId ? { id: userId } : null })
      await accounts.settled()
    }
    const databases = async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith(id))
    const savedNames = async () => (await createDexieRepository(`${id}-ada`).load()).pages.map((p) => p.page.name)
    return { server, accounts, signIn, databases, savedNames }
  }

  it('signing out uploads the last change, then removes the pages from this browser', async () => {
    const { server, accounts, signIn, databases } = browser()
    await signIn('ada')
    rename('Ada’s plan')
    expect(await accounts.leave()).toBe(true)
    expect(server.names()).toEqual(['Ada’s plan'])
    expect(await databases()).toEqual([])
    await signIn(null)

    await signIn('ada')
    expect(shownName()).toBe('Ada’s plan')
  })

  it('removes nothing when the upload fails, and uploads at the next sign-in', async () => {
    const { server, accounts, signIn, savedNames } = browser()
    await signIn('ada')
    await accounts.leave()
    await signIn(null)
    await signIn('ada')
    server.offline = true
    rename('Written offline')
    expect(await accounts.leave()).toBe(false)
    expect(shownName()).toBe('Written offline')

    // "Sign out anyway"
    await signIn(null)
    expect(await savedNames()).toEqual(['Written offline'])
    server.offline = false
    await signIn('ada')
    await vi.waitFor(() => expect(server.names()).toEqual(['Written offline']))
  })

  it('says so when a new device can’t download, never showing or uploading a demo page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { server, signIn, accounts } = browser()
    server.offline = true
    await signIn('ada')
    expect(useLocalSaveStore.getState().status).toBe('download-failed')

    server.offline = false
    useLocalSaveStore.getState().retry?.()
    await accounts.settled()
    expect(useLocalSaveStore.getState().status).toBe('ready')
    vi.restoreAllMocks()
  })

  it('a deleted account leaves nothing here, not even changes that never uploaded', async () => {
    const { server, accounts, signIn, databases } = browser()
    await signIn('ada')
    server.offline = true
    rename('Never uploaded')
    await accounts.forget()
    await signIn(null)
    expect(await databases()).toEqual([])
    expect(server.names()).not.toContain('Never uploaded')
  })

  it('shows another device’s edit, and keeps an edit made here since', async () => {
    const server = createFakeServer()
    const { signIn, accounts } = browser(server)
    await signIn('ada')
    rename('First')
    await accounts.leave()
    await signIn(null)
    await signIn('ada')

    const [id, row] = [...server.rows][0]
    const future = new Date(Date.now() + 60_000).toISOString()
    server.rows.set(id, { ...row, page: { ...row.page, name: 'From the phone' }, revision: row.revision + 1, editedAt: future })
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(shownName()).toBe('From the phone'))
  })
})
