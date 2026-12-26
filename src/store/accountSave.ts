import type { PageRepository } from '../data/persistence/types'
import { startLocalSave, useLocalSaveStore, type LocalSave } from './localSave'
import { usePGPageStore } from './pgPageStore'

/*
 * Local save per account (specs/backend-functionality.md BE-5.1). Follows who is
 * signed in and points local save at that account's own database, so one
 * person's pages never show for, or get saved to, another's account.
 */

type AuthSnapshot = { user: { id: string } | null }

type AccountSaveOptions = {
  auth: { getState: () => AuthSnapshot; subscribe: (listener: (state: AuthSnapshot) => void) => () => void }
  openRepository: (userId: string) => PageRepository
  start?: (repository: PageRepository) => LocalSave
}

export function startAccountSave({
  auth,
  openRepository,
  start = (repository) => startLocalSave({ repository }),
}: AccountSaveOptions): { settled: () => Promise<void>; stop: () => void } {
  let wanted: string | null = null
  let current: { save: LocalSave; loaded: boolean } | null = null
  let queue: Promise<void> = Promise.resolve()

  /** Saves the last changes, then lets go of the account's pages. */
  const close = async () => {
    if (!current) return
    const { save, loaded } = current
    current = null
    // Before it has loaded, the page store doesn't hold this account's pages, so there is nothing to save.
    if (loaded) await save.flush()
    save.stop()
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
      useLocalSaveStore.setState({ status: 'loading', saveFailed: false, unavailable: false })
      if (!userId || userId !== wanted) return
      const opened = { save: start(openRepository(userId)), loaded: false }
      current = opened
      void opened.save.ready.then(() => {
        opened.loaded = true
      })
    })
  }

  change(auth.getState().user?.id ?? null)
  const unsubscribe = auth.subscribe((state) => change(state.user?.id ?? null))

  return {
    settled: async () => {
      await queue
      await current?.save.ready
    },
    stop: () => {
      unsubscribe()
      change(null)
    },
  }
}
