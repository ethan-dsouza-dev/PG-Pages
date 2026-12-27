import { create } from 'zustand'
import type { PageRepository } from '../data/persistence/types'
import type { Sync, SyncStatus } from '../data/sync/syncEngine'
import type { SyncStore } from '../data/sync/types'
import { startLocalSave, useLocalSaveStore, type LocalSave } from './localSave'
import { usePGPageStore } from './pgPageStore'

/*
 * Local save and sync per account (specs/backend-functionality.md §4, BE-5.1).
 * Follows who is signed in and points local save at that account's own
 * database, so one person's pages never show for, or get saved to, another's
 * account.
 */

type AuthSnapshot = { user: { id: string } | null }

/** One account's storage. `online` is absent when sign-in is simulated: nothing to sync with. */
export type AccountStorage = {
  repository: PageRepository
  online?: { store: Pick<SyncStore, 'clearIfUploaded' | 'destroy'>; sync: Sync }
}

type AccountSaveOptions = {
  auth: { getState: () => AuthSnapshot; subscribe: (listener: (state: AuthSnapshot) => void) => () => void }
  open: (userId: string, onStatus: (status: SyncStatus) => void) => AccountStorage
  start?: (repository: PageRepository) => LocalSave
  /** How long signing out waits for the last upload. */
  uploadPatienceMs?: number
}

const useSyncStore = create<{ status: SyncStatus | null }>()(() => ({ status: null }))

/** What the status line shows, or null when there is no account to sync with. */
export const useSyncStatus = () => useSyncStore((s) => s.status)

type Opened = AccountStorage & { save: LocalSave | null; loaded: boolean; closed: boolean; begun: Promise<void> }

export function startAccountSave({
  auth,
  open,
  start = (repository) => startLocalSave({ repository }),
  uploadPatienceMs = 20_000,
}: AccountSaveOptions) {
  let wanted: string | null = null
  let current: Opened | null = null
  let queue: Promise<void> = Promise.resolve()

  /** Stops everything for this account without saving. */
  const release = (account: Opened) => {
    account.closed = true
    account.save?.stop()
    account.online?.sync.stop()
    if (current === account) current = null
  }

  /** Saves the last changes, then lets go of the account's pages. */
  const close = async () => {
    const account = current
    if (!account) return
    // Before it has loaded, the page store doesn't hold this account's pages, so there is nothing to save.
    if (account.loaded) await account.save?.flush()
    release(account)
  }

  const begin = async (account: Opened) => {
    if (account.online) {
      try {
        // A device new to this account shows nothing until its pages are here (BE-4.3).
        await account.online.sync.prepare()
      } catch (error) {
        if (account.closed) return
        console.error('[sync] First download failed', error)
        const retry = () => {
          useLocalSaveStore.setState({ status: 'loading', retry: null })
          account.begun = begin(account)
        }
        useLocalSaveStore.setState({ status: 'download-failed', retry })
        return
      }
    }
    if (account.closed) return
    account.save = start(account.repository)
    await account.save.ready
    if (account.closed) return
    account.loaded = true
    account.online?.sync.start()
  }

  const change = (userId: string | null) => {
    if (userId === wanted) return
    wanted = userId
    // At once, so the next account never sees these pages while they are being saved.
    useLocalSaveStore.setState({ status: 'loading' })
    // One change at a time, in order.
    queue = queue.then(async () => {
      await close()
      usePGPageStore.setState(usePGPageStore.getInitialState(), true)
      useLocalSaveStore.setState({ status: 'loading', retry: null, saveFailed: false, unavailable: false })
      useSyncStore.setState({ status: null })
      if (!userId || userId !== wanted) return
      const storage = open(userId, (status) => {
        if (!account.closed) useSyncStore.setState({ status })
      })
      const account: Opened = { ...storage, save: null, loaded: false, closed: false, begun: Promise.resolve() }
      current = account
      account.begun = begin(account)
    })
  }

  /**
   * Before signing out: uploads everything, then removes this account's pages
   * from the browser (BE-5.3). False, with nothing removed, if anything could
   * not be uploaded.
   */
  const leave = async (): Promise<boolean> => {
    const account = current
    if (!account?.online || !account.loaded) return true
    const { store, sync } = account.online
    const { save } = account
    const deadline = new Promise<false>((resolve) => setTimeout(() => resolve(false), uploadPatienceMs))

    // Twice, in case the daily reset or another tab saved something during the first upload.
    for (let attempt = 0; attempt < 2; attempt++) {
      await save?.flush()
      const { saveFailed, unavailable } = useLocalSaveStore.getState()
      // Changes that exist only on screen can't be uploaded.
      if (saveFailed || unavailable || account.closed) return false
      if (!(await Promise.race([sync.run(), deadline]))) return false
      if (account.closed) return false
      if (await store.clearIfUploaded()) {
        release(account)
        useLocalSaveStore.setState({ status: 'loading' })
        await store.destroy().catch((error) => console.error('[local save] Could not remove the empty database', error))
        return true
      }
    }
    return false
  }

  /** After the account was deleted: drops its pages from this browser, uploaded or not (BE-5.4). */
  const forget = async (): Promise<void> => {
    const account = current
    if (!account) return
    release(account)
    useLocalSaveStore.setState({ status: 'loading' })
    await account.online?.store.destroy()
  }

  change(auth.getState().user?.id ?? null)
  const unsubscribe = auth.subscribe((state) => change(state.user?.id ?? null))

  return {
    leave,
    forget,
    settled: async () => {
      await queue
      await current?.begun
    },
    stop: () => {
      unsubscribe()
      change(null)
    },
  }
}
