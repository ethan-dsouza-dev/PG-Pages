import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOCK_ADS } from '../data/mock/ads'
import { createMockPage } from '../data/mock/pgPage'
import { createMemoryRepository } from '../data/persistence/memoryRepository'
import type { LoadedData, StoredPage } from '../data/persistence/types'
import { rotationWeek } from '../domain/galleryWall'
import { activePage, addEmptyPage, collectionOf } from '../domain/pages'
import type { PGPage } from '../domain/types'
import { requestPersistentStorage, startLocalSave, useLocalSaveStore, type LocalSave } from './localSave'
import { DEFAULT_HOURS } from '../domain/timeline'
import { usePGPageStore } from './pgPageStore'

const NOW = new Date('2026-12-03T10:00:00Z')

const page = (id: string, name = id): PGPage => ({ ...createMockPage(NOW, 'UTC'), id, name })
const stored = (p: PGPage, order: number): StoredPage => ({ id: p.id, page: p, order, updatedAt: NOW.toISOString() })

let running: LocalSave | null = null
let ids = 0

function start(initial?: Partial<LoadedData>) {
  const repository = createMemoryRepository(initial)
  running = startLocalSave({
    repository,
    now: () => NOW,
    newId: () => `new-${++ids}`,
    requestPersist: async () => {},
  })
  return { repository, local: running }
}

/** Runs the save delay and waits for the save to land. */
async function settle(local: LocalSave) {
  await vi.runAllTimersAsync()
  await local.flush()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  usePGPageStore.setState({ ...collectionOf(createMockPage(NOW, 'UTC')), dayHours: DEFAULT_HOURS, adPool: MOCK_ADS })
  useLocalSaveStore.setState({ status: 'loading', saveFailed: false, unavailable: false })
})

afterEach(() => {
  running?.stop()
  running = null
  vi.useRealTimers()
})

describe('local save: loading', () => {
  it('first visit saves the demo page under a fresh id (LS-3.2)', async () => {
    const { repository, local } = start()
    await local.ready
    const state = usePGPageStore.getState()

    expect(state.pages).toHaveLength(1)
    expect(state.pages[0].id).toBe('new-' + ids)
    expect(state.pages[0].goals.length).toBeGreaterThan(0)
    expect(useLocalSaveStore.getState().status).toBe('ready')

    await settle(local)
    const saved = repository.stored()
    expect(saved.pages.map((p) => p.id)).toEqual([state.pages[0].id])
    expect(saved.settings.activePageId).toBe(state.pages[0].id)
  })

  it('loads saved pages in order and shows the last-shown page (LS-3.3, LS-3.4)', async () => {
    const a = page('a')
    const b = page('b')
    const { local } = start({ pages: [stored(b, 1), stored(a, 0)], settings: { activePageId: 'b', dayHours: { startHour: 6, endHour: 23 } } })
    await local.ready

    const state = usePGPageStore.getState()
    expect(state.pages.map((p) => p.id)).toEqual(['a', 'b'])
    expect(state.activePageId).toBe('b')
    expect(state.dayHours).toEqual({ startHour: 6, endHour: 23 })
  })

  it('falls back to the first page when the last-shown one is gone', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'missing' } })
    await local.ready
    expect(usePGPageStore.getState().activePageId).toBe('a')
    await settle(local)
    expect(repository.stored().settings.activePageId).toBe('a')
  })

  it('runs the daily reset after loading and saves it (LS-3.5)', async () => {
    const stale = { ...page('a'), lastResetAt: '2026-12-01T00:00:00.000Z' }
    stale.goals = stale.goals.map((g) => (g.scope === 'day' ? { ...g, completed: true } : g))
    const { local, repository } = start({ pages: [stored(stale, 0)] })
    await local.ready

    expect(activePage(usePGPageStore.getState()).goals.filter((g) => g.scope === 'day').every((g) => !g.completed)).toBe(true)
    await settle(local)
    expect(repository.stored().pages[0].page.lastResetAt).not.toBe(stale.lastResetAt)
  })

  it('keeps working in memory when storage is unavailable (LS-6.2)', async () => {
    const repository = createMemoryRepository()
    repository.failLoad = true
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    running = startLocalSave({ repository, now: () => NOW, requestPersist: async () => {} })
    await running.ready

    expect(useLocalSaveStore.getState()).toMatchObject({ status: 'ready', unavailable: true })
    expect(usePGPageStore.getState().pages).toHaveLength(1)
    error.mockRestore()
  })
})

describe('local save: saving', () => {
  it('waits for changes to settle, then writes once (LS-4.1)', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    repository.saves.length = 0

    usePGPageStore.getState().renamePage('A')
    usePGPageStore.getState().renamePage('AB')
    await vi.advanceTimersByTimeAsync(400)
    expect(repository.saves).toHaveLength(0)

    await settle(local)
    expect(repository.saves).toHaveLength(1)
    expect(repository.stored().pages[0].page.name).toBe('AB')
  })

  it('writes only the pages that changed (LS-4.2)', async () => {
    const { local, repository } = start({
      pages: [stored(page('a'), 0), stored(page('b'), 1)],
      settings: { activePageId: 'a', dayHours: DEFAULT_HOURS },
    })
    await local.ready
    await settle(local)
    repository.saves.length = 0

    const goalId = activePage(usePGPageStore.getState()).goals[0].id
    usePGPageStore.getState().toggleGoal(goalId)
    await settle(local)

    expect(repository.saves).toHaveLength(1)
    expect(repository.saves[0].pages.map((p) => p.id)).toEqual(['a'])
    expect(repository.saves[0].settings).toEqual({})
  })

  it('saves a new page in order with the shown page (LS-4.6)', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    usePGPageStore.setState((s) => addEmptyPage(s, 'b'))
    await settle(local)

    const saved = repository.stored()
    expect(saved.pages.map((p) => [p.id, p.order])).toEqual([['a', 0], ['b', 1]])
    expect(saved.settings.activePageId).toBe('b')
  })

  it('saves the day sheet hours and the gallery wall for this week (LS-5)', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    usePGPageStore.getState().setDayHours({ startHour: 6, endHour: 23 })
    usePGPageStore.getState().changeGalleryAd(0)
    await settle(local)

    const { settings } = repository.stored()
    expect(settings.dayHours).toEqual({ startHour: 6, endHour: 23 })
    expect(settings.galleryWall).toEqual({
      week: rotationWeek(NOW),
      adIds: usePGPageStore.getState().galleryAds.map((ad) => ad.id),
    })
  })

  it('restores this week’s wall on load', async () => {
    const adIds = [MOCK_ADS[3].id, MOCK_ADS[0].id, MOCK_ADS[1].id]
    const { local } = start({
      pages: [stored(page('a'), 0)],
      settings: { galleryWall: { week: rotationWeek(NOW), adIds } },
    })
    await local.ready
    expect(usePGPageStore.getState().galleryAds.map((ad) => ad.id)).toEqual(adIds)
  })

  it('does not save UI-only changes', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    repository.saves.length = 0

    usePGPageStore.getState().openTaskWindow({ mode: 'new', prefill: {} as never })
    await settle(local)
    expect(repository.saves).toHaveLength(0)
  })

  it('flags a failed save and retries everything on the next change (LS-6.1)', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})

    repository.failNextSave = true
    usePGPageStore.getState().renamePage('First')
    await local.flush()
    expect(useLocalSaveStore.getState().saveFailed).toBe(true)

    usePGPageStore.getState().setDayHours({ startHour: 6, endHour: 23 })
    await settle(local)
    expect(useLocalSaveStore.getState().saveFailed).toBe(false)
    expect(repository.stored().pages[0].page.name).toBe('First')
    expect(repository.stored().settings.dayHours).toEqual({ startHour: 6, endHour: 23 })
    error.mockRestore()
  })

  it('saves at once when the tab is hidden (LS-4.4)', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)

    usePGPageStore.getState().renamePage('Quick')
    window.dispatchEvent(new Event('pagehide'))
    await local.flush()
    expect(repository.stored().pages[0].page.name).toBe('Quick')
  })
})

describe('local save: what sync needs', () => {
  it('marks user edits with their time, but not the daily reset (BE-4.6)', async () => {
    const stale = { ...page('a'), lastResetAt: '2026-12-01T10:00:00.000Z' }
    const { local, repository } = start({ pages: [stored(stale, 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    expect(repository.saves.at(-1)?.pages).toHaveLength(1)
    expect(repository.saves.at(-1)?.pages[0].editedAt).toBeUndefined()

    usePGPageStore.getState().renamePage('Edited')
    await settle(local)
    expect(repository.saves.at(-1)?.pages[0].editedAt).toBe(NOW.toISOString())

    // Changing the reset time moves lastResetAt too, but is the user's doing.
    usePGPageStore.getState().setResetTime('09:30', NOW)
    await settle(local)
    expect(repository.saves.at(-1)?.pages[0].editedAt).toBe(NOW.toISOString())
  })

  it('hands back which copy a page came from (BE-4.7)', async () => {
    const { local, repository } = start({ pages: [{ ...stored(page('a'), 0), lineage: 'copy-1' }], settings: { activePageId: 'a' } })
    await local.ready
    usePGPageStore.getState().renamePage('Edited')
    await settle(local)
    expect(repository.saves.at(-1)?.pages[0].lineage).toBe('copy-1')
  })

  it('tells an ad swap from this week’s automatic pick', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    expect(repository.saves.at(-1)).toMatchObject({ wallChosen: false })
    usePGPageStore.getState().changeGalleryAd(0)
    await settle(local)
    expect(repository.saves.at(-1)).toMatchObject({ wallChosen: true })
  })

  it('does not lose an edit made while saving, just before a changed page loads', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    const save = repository.save
    repository.save = async (change) => {
      await save(change)
      repository.save = save
      usePGPageStore.getState().renamePage('Typed during the save')
    }
    usePGPageStore.getState().renamePage('First')
    repository.emitExternalChange()
    await settle(local)
    await settle(local)
    expect(usePGPageStore.getState().pages[0].name).toBe('Typed during the save')
    expect(repository.stored().pages[0].page.name).toBe('Typed during the save')
  })

  it('does not lose an edit made while a changed page is loading', async () => {
    const { local, repository } = start({ pages: [stored(page('a'), 0)], settings: { activePageId: 'a' } })
    await local.ready
    await settle(local)
    const load = repository.load
    repository.load = async () => {
      const data = await load()
      repository.load = load
      usePGPageStore.getState().renamePage('Typed meanwhile')
      return data
    }
    repository.emitExternalChange()
    await settle(local)
    await settle(local)
    expect(usePGPageStore.getState().pages[0].name).toBe('Typed meanwhile')
    expect(repository.stored().pages[0].page.name).toBe('Typed meanwhile')
  })
})

describe('local save: other tabs (LS-7.2)', () => {
  it('picks up another tab’s save and keeps this tab’s shown page', async () => {
    const { local, repository } = start({
      pages: [stored(page('a'), 0), stored(page('b'), 1)],
      settings: { activePageId: 'a' },
    })
    await local.ready
    await settle(local)

    // Another tab renames page b and shows it.
    await repository.save({ pages: [stored(page('b', 'Renamed'), 1)], settings: { activePageId: 'b' } })
    repository.saves.length = 0
    repository.emitExternalChange()
    await settle(local)

    const state = usePGPageStore.getState()
    expect(state.pages[1].name).toBe('Renamed')
    expect(state.activePageId).toBe('a')
    // No echo save back to the other tab.
    expect(repository.saves).toHaveLength(0)
  })
})

describe('requestPersistentStorage (LS-2.5)', () => {
  it('asks only where the browser decides silently', async () => {
    const persist = vi.fn(async () => true)
    const nav = (userAgent: string) =>
      ({ userAgent, storage: { persist, persisted: async () => false } }) as unknown as Navigator

    await requestPersistentStorage(nav('Mozilla/5.0 Firefox/140.0'))
    expect(persist).not.toHaveBeenCalled()
    await requestPersistentStorage(nav('Mozilla/5.0 Chrome/140.0'))
    expect(persist).toHaveBeenCalledOnce()
  })
})
