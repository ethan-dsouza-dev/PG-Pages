import { isPGPage } from '../../domain/storedPage'
import { isWaiting } from '../persistence/dexieRepository'
import { SyncError, type RemotePages, type SyncStore } from './types'

/** What the status line says (BE-4.8). */
export type SyncStatus = 'saved' | 'saving' | 'offline' | 'failed' | 'outdated'

/** Wait after the last save before uploading; pages are big (BE-4.1). */
export const UPLOAD_DELAY_MS = 5000
/** While the page is on screen, look for other devices' changes, and retry, this often. */
export const CHECK_EVERY_MS = 60_000

type SyncOptions = {
  store: SyncStore
  remote: RemotePages
  onStatus?: (status: SyncStatus) => void
  /** Keeps two tabs of one account from syncing at once. */
  lockName?: string
}

export type Sync = {
  /** On a device with no pages yet, downloads them. Rejects if that failed (BE-4.3). */
  prepare: () => Promise<void>
  /** Starts syncing in the background. */
  start: () => void
  /** Downloads and uploads now. True when the server and this device agree. */
  run: () => Promise<boolean>
  stop: () => void
}

/** Runs `work` while holding a lock shared by all tabs, where the browser has them. */
function exclusively<T>(name: string | undefined, work: () => Promise<T>): Promise<T> {
  return name && navigator.locks ? navigator.locks.request(name, work) as Promise<T> : work()
}

/** Keeps an account's local pages and the server in step (specs/backend-functionality.md §4). */
export function createSync({ store, remote, onStatus = () => {}, lockName }: SyncOptions): Sync {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let next: Promise<boolean> | null = null
  const cleanups: (() => void)[] = []

  const syncWall = async () => {
    const { wall, chosen } = await store.wall()
    const theirs = await remote.wall()
    if (stopped) return
    // A swap here goes up. Otherwise the first wall of the week that reached the server is everyone's.
    if (wall && (chosen || !theirs || theirs.week < wall.week)) {
      await remote.saveWall(wall)
      await store.wallUploaded(wall)
    } else if (theirs && JSON.stringify(theirs) !== JSON.stringify(wall)) {
      await store.receiveWall(theirs)
    }
  }

  /** Takes in what other devices changed. Returns the pages this app can't read, which it must not write to. */
  const download = async (): Promise<Set<string>> => {
    const unreadable = new Set<string>()
    const entries = await remote.list()
    const rows = new Map((await store.rows()).map((row) => [row.id, row]))
    for (const { id, revision, deleted } of entries) {
      if (stopped) return unreadable
      const row = rows.get(id)
      rows.delete(id)
      if (row?.revision !== undefined && row.revision >= revision) continue
      if (deleted) {
        await store.receiveDeletion(id, revision)
        continue
      }
      const page = await remote.fetch(id)
      if (stopped) return unreadable
      if (page === 'unreadable') unreadable.add(id)
      else if (page) await store.receive(page)
    }
    for (const row of rows.values()) {
      if (row.revision !== undefined) await store.forgetServerCopy(row.id)
    }
    return unreadable
  }

  /** Uploads waiting pages. Returns whether another device got in first, and any refusal. */
  const upload = async (skip: Set<string>) => {
    let conflict = false
    let refusal: SyncError | null = null
    for (const row of await store.rows()) {
      if (stopped) break
      // A damaged local page stays here untouched (LS-3.6); it must not replace a good one.
      if (!isWaiting(row) || skip.has(row.id) || !isPGPage(row.page)) continue
      try {
        const result = await remote.save(row, row.revision)
        if (result === 'conflict') conflict = true
        else await store.uploaded(row.id, row.saves ?? 0, result)
      } catch (error) {
        // One page the server won't take must not hold up the others.
        if (!(error instanceof SyncError) || error.kind === 'offline') throw error
        refusal = error
      }
    }
    return { conflict, refusal }
  }

  const cycle = async (): Promise<boolean> => {
    if (stopped) return false
    try {
      let unreadable = new Set<string>()
      let result = { conflict: true, refusal: null as SyncError | null }
      for (let attempt = 0; result.conflict && attempt < 3 && !stopped; attempt++) {
        unreadable = await download()
        result = await upload(unreadable)
      }
      if (!stopped) await syncWall()
      if (stopped) return false
      if (result.refusal) throw result.refusal
      if (unreadable.size) {
        onStatus('outdated')
        return false
      }
      // Something may have been saved meanwhile; its own upload is already on the way.
      const waiting = result.conflict || (await store.rows()).some(isWaiting)
      onStatus(waiting ? 'saving' : 'saved')
      return !waiting
    } catch (error) {
      if (stopped) return false
      const offline = error instanceof SyncError && error.kind === 'offline'
      if (!offline) console.error('[sync] Could not sync', error)
      onStatus(offline ? 'offline' : 'failed')
      return false
    }
  }

  const run = (): Promise<boolean> => {
    if (timer) clearTimeout(timer)
    timer = null
    // Calls made while a run is waiting its turn share it; one already going may have missed the latest save.
    next ??= queue.then(() => {
      next = null
      return exclusively(lockName, cycle)
    })
    queue = next.catch(() => {})
    return next
  }

  return {
    async prepare() {
      if ((await store.rows()).length > 0) return
      if (!(await run()) && (await store.rows()).length === 0) throw new Error("Couldn't download pages")
    },

    start() {
      if (stopped) return
      const hidden = () => document.visibilityState === 'hidden'
      const onVisibility = () => {
        // Coming back: see what other devices did. Leaving: don't sit on a waiting upload.
        if (!hidden() || timer) void run()
      }
      const onOnline = () => void run()
      const onOffline = () => onStatus('offline')
      const interval = setInterval(() => {
        if (!hidden()) void run()
      }, CHECK_EVERY_MS)
      document.addEventListener('visibilitychange', onVisibility)
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
      cleanups.push(
        store.onSaved(() => {
          onStatus(navigator.onLine === false ? 'offline' : 'saving')
          if (hidden()) void run()
          else {
            if (timer) clearTimeout(timer)
            timer = setTimeout(() => void run(), UPLOAD_DELAY_MS)
          }
        }),
        () => clearInterval(interval),
        () => document.removeEventListener('visibilitychange', onVisibility),
        () => window.removeEventListener('online', onOnline),
        () => window.removeEventListener('offline', onOffline),
      )
      void run()
    },

    run,

    stop() {
      stopped = true
      if (timer) clearTimeout(timer)
      cleanups.forEach((cleanup) => cleanup())
    },
  }
}
