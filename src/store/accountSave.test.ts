import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { create } from 'zustand'
import { createMemoryRepository } from '../data/persistence/memoryRepository'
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
    openRepository: database,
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
