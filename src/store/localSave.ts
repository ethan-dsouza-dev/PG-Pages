import { create } from 'zustand'
import { createMockPage } from '../data/mock/pgPage'
import type { LoadedData, PageRepository, SaveChange, Settings, StoredPage } from '../data/persistence/types'
import { GALLERY_AD_COUNT } from '../domain/ads'
import { restoreWall, rotationWeek, saveWall, type SavedGalleryWall } from '../domain/galleryWall'
import type { PGPage } from '../domain/types'
import { usePGPageStore } from './pgPageStore'

/*
 * Local save (specs/local-save-functionality.md). Loads the user's pages and
 * settings into the page store on start, then saves what changed a moment
 * after each change. The page store itself knows nothing about storage.
 */

export type LocalSaveState = {
  /** 'loading' until saved data is in the page store (LS-3.1). */
  status: 'loading' | 'ready'
  /** The last save failed (LS-6.1). Clears after a save succeeds. */
  saveFailed: boolean
  /** Storage could not be read at all; changes stay in memory (LS-6.2). */
  unavailable: boolean
}

export const useLocalSaveStore = create<LocalSaveState>()(() => ({
  status: 'loading',
  saveFailed: false,
  unavailable: false,
}))

/** True when the "Changes couldn't be saved" notice should show. */
export function useSaveProblem(): boolean {
  return useLocalSaveStore((s) => s.saveFailed || s.unavailable)
}

export function useLocalSaveStatus(): LocalSaveState['status'] {
  return useLocalSaveStore((s) => s.status)
}

/** Wait after the last change before saving (LS-4.1). */
export const SAVE_DELAY_MS = 500

/**
 * LS-2.5: asks the browser to keep the data, but only where it decides without
 * asking the user. Firefox shows a prompt, so it is skipped there.
 */
export async function requestPersistentStorage(nav: Navigator = navigator): Promise<void> {
  if (/firefox/i.test(nav.userAgent)) return
  try {
    if (!nav.storage?.persist || (await nav.storage.persisted?.())) return
    await nav.storage.persist()
  } catch {
    // Not supported or refused: the data just isn't protected from eviction.
  }
}

type LocalSaveOptions = {
  repository: PageRepository
  store?: typeof usePGPageStore
  status?: typeof useLocalSaveStore
  now?: () => Date
  delayMs?: number
  random?: () => number
  newId?: () => string
  requestPersist?: () => Promise<void>
  /** Where to listen for the tab being hidden or closed (LS-4.4). */
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'> & { document: Document }
}

/** What was last written, so only changes are saved (LS-4.2). */
type Snapshot = {
  pages: Map<string, PGPage>
  activePageId?: string
  showFullDay?: boolean
  wallKey?: string
}

const wallKey = (wall: SavedGalleryWall) => `${wall.week}|${wall.adIds.join(',')}`
const isEmpty = (change: SaveChange) => change.pages.length === 0 && Object.keys(change.settings).length === 0

export type LocalSave = {
  /** Settles once saved data is in the store (or loading gave up). */
  ready: Promise<void>
  /** Saves anything waiting now, skipping the delay. */
  flush: () => Promise<void>
  stop: () => void
}

export function startLocalSave({
  repository,
  store = usePGPageStore,
  status = useLocalSaveStore,
  now = () => new Date(),
  delayMs = SAVE_DELAY_MS,
  random = Math.random,
  newId = () => crypto.randomUUID(),
  requestPersist = requestPersistentStorage,
  target = window,
}: LocalSaveOptions): LocalSave {
  let saved: Snapshot = { pages: new Map() }
  /** The week the wall on screen was picked for; swaps keep it (LS-5.2). */
  let wallWeek = rotationWeek(now())
  let timer: ReturnType<typeof setTimeout> | null = null
  let queue: Promise<void> = Promise.resolve()
  let persistRequested = false
  let stopped = false
  const cleanups: (() => void)[] = []

  /** What differs from the last save, and the snapshot to keep once it is written. */
  const pending = (): { change: SaveChange; next: Snapshot } => {
    const s = store.getState()
    const updatedAt = now().toISOString()
    const pages: StoredPage[] = s.pages.flatMap((page, order) =>
      saved.pages.get(page.id) === page ? [] : [{ id: page.id, page, order, updatedAt }],
    )
    const settings: Partial<Settings> = {}
    if (s.activePageId !== saved.activePageId) settings.activePageId = s.activePageId
    if (s.showFullDay !== saved.showFullDay) settings.showFullDay = s.showFullDay
    const wall = saveWall(s.galleryAds, wallWeek)
    if (wallKey(wall) !== saved.wallKey) settings.galleryWall = wall
    return {
      change: { pages, settings },
      next: {
        pages: new Map(s.pages.map((p) => [p.id, p])),
        activePageId: s.activePageId,
        showFullDay: s.showFullDay,
        wallKey: wallKey(wall),
      },
    }
  }

  const flush = (): Promise<void> => {
    if (timer) clearTimeout(timer)
    timer = null
    // One save at a time, in order, so an older save never lands after a newer one.
    queue = queue.then(async () => {
      if (status.getState().unavailable) return
      const { change, next } = pending()
      if (isEmpty(change)) return
      try {
        await repository.save(change)
        saved = next
        if (status.getState().saveFailed) status.setState({ saveFailed: false })
        if (!persistRequested) {
          persistRequested = true
          void requestPersist()
        }
      } catch (error) {
        // LS-6.1: keep working in memory; the snapshot is unchanged, so the next save retries all of it.
        console.error("[local save] Changes couldn't be saved", error)
        status.setState({ saveFailed: true })
      }
    })
    return queue
  }

  const schedule = () => {
    if (stopped) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void flush(), delayMs)
  }

  /**
   * Puts loaded data into the store. `keepActiveId` keeps this tab's shown page
   * when another tab saved (LS-7.2); on start the saved one is shown (LS-3.4).
   */
  const apply = (data: LoadedData, keepActiveId?: string) => {
    const pages = data.pages.map((p) => p.page)
    const ids = new Set(pages.map((p) => p.id))
    const pick = (id: string | undefined) => (id && ids.has(id) ? id : undefined)
    const activePageId = pick(keepActiveId) ?? pick(data.settings.activePageId) ?? pages[0].id

    const s = store.getState()
    const week = rotationWeek(now())
    const galleryAds = restoreWall(s.adPool, data.settings.galleryWall, week, GALLERY_AD_COUNT, random)
    const sameWall = s.galleryAds.length === galleryAds.length && s.galleryAds.every((ad, i) => ad.id === galleryAds[i].id)
    wallWeek = week

    store.setState({
      pages,
      activePageId,
      showFullDay: data.settings.showFullDay ?? s.showFullDay,
      ...(sameWall ? {} : { galleryAds }),
    })
    saved = {
      pages: new Map(data.pages.map((p) => [p.id, p.page])),
      // Another tab's shown page is not ours to overwrite back (LS-7.2), so it counts as saved.
      activePageId: keepActiveId !== undefined ? activePageId : data.settings.activePageId,
      showFullDay: data.settings.showFullDay,
      wallKey: data.settings.galleryWall ? wallKey(data.settings.galleryWall) : undefined,
    }
  }

  /** LS-3.2: the demo page, with a fresh id, saved as the first page. */
  const firstVisit = (settings: Partial<Settings>): LoadedData => {
    const page: PGPage = { ...createMockPage(now()), id: newId() }
    return { pages: [{ id: page.id, page, order: 0, updatedAt: now().toISOString() }], settings, skipped: 0 }
  }

  const reloadFromOtherTab = async () => {
    if (stopped) return
    // Our own waiting changes go first; the other tab's land on top of them.
    await flush()
    try {
      const data = await repository.load()
      if (!stopped && data.pages.length) apply(data, store.getState().activePageId)
    } catch (error) {
      console.error('[local save] Could not reload changes from another tab', error)
    }
  }

  const ready = (async () => {
    let data: LoadedData
    try {
      data = await repository.load()
    } catch (error) {
      console.error('[local save] Storage unavailable; changes stay in memory', error)
      status.setState({ status: 'ready', unavailable: true })
      return
    }
    if (stopped) return

    if (data.pages.length === 0 && data.skipped > 0) {
      // LS-3.6 / LS-6.3: every saved page is unreadable. Show the demo in memory and never write over them.
      status.setState({ status: 'ready', unavailable: true })
      return
    }

    const isFirstVisit = data.pages.length === 0
    apply(isFirstVisit ? firstVisit(data.settings) : data)
    if (isFirstVisit) saved = { ...saved, pages: new Map() }

    cleanups.push(
      store.subscribe((s, prev) => {
        if (
          s.pages !== prev.pages ||
          s.activePageId !== prev.activePageId ||
          s.showFullDay !== prev.showFullDay ||
          s.galleryAds !== prev.galleryAds
        ) {
          schedule()
        }
      }),
      repository.onExternalChange(() => void reloadFromOtherTab()),
    )

    // LS-3.5: a page left closed past its reset time opens already reset.
    store.getState().runDailyResetIfDue(now())
    // Saves the seed, a new week's wall, or a fixed-up shown page, if any.
    schedule()

    // LS-4.4: don't wait out the delay when the tab is hidden or closing.
    const onHide = () => {
      if (target.document.visibilityState === 'hidden') void flush()
    }
    const onPageHide = () => void flush()
    target.document.addEventListener('visibilitychange', onHide)
    target.addEventListener('pagehide', onPageHide)
    cleanups.push(() => {
      target.document.removeEventListener('visibilitychange', onHide)
      target.removeEventListener('pagehide', onPageHide)
    })

    status.setState({ status: 'ready' })
  })()

  return {
    ready,
    flush,
    stop: () => {
      stopped = true
      if (timer) clearTimeout(timer)
      cleanups.forEach((c) => c())
    },
  }
}
