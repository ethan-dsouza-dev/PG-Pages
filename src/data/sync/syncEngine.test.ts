import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMockPage } from '../mock/pgPage'
import { createDexieRepository } from '../persistence/dexieRepository'
import type { StoredPage } from '../persistence/types'
import { createFakeServer } from './fakeRemote'
import { createSync, type SyncStatus } from './syncEngine'

const BASE = createMockPage(new Date('2026-12-03T10:00:00Z'), 'UTC')
const at = (hour: number) => `2026-12-03T${String(hour).padStart(2, '0')}:00:00.000Z`
const P = 'page-1'

let count = 0
const names: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(names.splice(0).map((n) => Dexie.delete(n)))
})

/** One browser signed in to the account. */
function device(server: ReturnType<typeof createFakeServer>) {
  const name = `sync-test-${++count}`
  names.push(name)
  const store = createDexieRepository(name)
  const statuses: SyncStatus[] = []
  const sync = createSync({ store, remote: server.remote, onStatus: (s) => statuses.push(s) })
  const read = async (id = P) => (await store.load()).pages.find((p) => p.id === id)
  /** Saves the page as local save would: on top of the copy last loaded. */
  const edit = async (pageName: string, hour: number | null, { id = P, from }: { id?: string; from?: StoredPage } = {}) => {
    const loaded = from ?? (await read(id))
    await store.save({
      pages: [{
        id,
        page: { ...(loaded?.page ?? BASE), id, name: pageName },
        order: 0,
        updatedAt: at(23),
        editedAt: hour === null ? undefined : at(hour),
        lineage: loaded?.lineage,
      }],
      settings: {},
    })
  }
  const lost = async () => {
    const db = await new Dexie(name).open()
    const copies = (await db.table('lost').toArray()) as { copy: { page: { name: string } } }[]
    db.close()
    return copies.map((c) => c.copy.page.name)
  }
  const shown = async (id = P) => (await read(id))?.page.name
  return { store, sync, statuses, read, edit, lost, shown }
}

/** A laptop and a phone that both have the page as "Start", last edited at 08:00. */
async function twoDevices() {
  const server = createFakeServer()
  const laptop = device(server)
  const phone = device(server)
  await laptop.edit('Start', 8)
  await laptop.sync.run()
  await phone.sync.run()
  expect(await phone.shown()).toBe('Start')
  return { server, laptop, phone }
}

describe('syncing between devices', () => {
  it('carries an edit from one device to the other', async () => {
    const { laptop, phone } = await twoDevices()
    await laptop.edit('Edited on laptop', 9)
    expect(await laptop.sync.run()).toBe(true)
    expect(await phone.sync.run()).toBe(true)
    expect(await phone.shown()).toBe('Edited on laptop')
    expect(phone.statuses.at(-1)).toBe('saved')
  })

  it('downloads only pages that changed', async () => {
    const { server, laptop, phone } = await twoDevices()
    server.fetches = 0
    await laptop.sync.run()
    await phone.sync.run()
    expect(server.fetches).toBe(0)
  })

  it('tells the page store when a download replaced a page', async () => {
    const { laptop, phone } = await twoDevices()
    const changed = vi.fn()
    phone.store.onExternalChange(changed)
    await phone.sync.run()
    expect(changed).not.toHaveBeenCalled()
    await laptop.edit('New', 9)
    await laptop.sync.run()
    await phone.sync.run()
    expect(changed).toHaveBeenCalled()
  })

  it('uploads pages from before sync existed', async () => {
    const server = createFakeServer()
    const old = device(server)
    const raw = new Dexie(names.at(-1)!)
    raw.version(1).stores({ pages: 'id, order', settings: 'key' })
    await raw.table('pages').put({ id: P, page: { ...BASE, id: P, name: 'Phase 2' }, order: 0, updatedAt: at(7) })
    raw.close()
    expect(await old.sync.run()).toBe(true)
    expect(server.names()).toEqual(['Phase 2'])
  })
})

describe('conflicts (BE-4.5)', () => {
  it('keeps the later edit, whichever device syncs last, and keeps a copy of the other', async () => {
    for (const [laptopHour, phoneHour, winner, loser] of [[10, 9, 'Laptop', 'Phone'], [9, 10, 'Phone', 'Laptop']] as const) {
      const { server, laptop, phone } = await twoDevices()
      await phone.edit('Phone', phoneHour)
      await laptop.edit('Laptop', laptopHour)
      await phone.sync.run()
      expect(await laptop.sync.run()).toBe(true)
      await phone.sync.run()
      expect(server.names()).toEqual([winner])
      expect([await laptop.shown(), await phone.shown()]).toEqual([winner, winner])
      expect(await laptop.lost()).toEqual([loser])
    }
  })

  it('never lets the daily reset beat last night’s edits (BE-4.6)', async () => {
    const { server, laptop, phone } = await twoDevices()
    await phone.edit('Edited at night', 22)
    await phone.sync.run()
    // Next morning the laptop resets its older copy: a change, but not an edit.
    await laptop.edit('Start', null)
    await laptop.sync.run()
    expect(server.names()).toEqual(['Edited at night'])
    expect(await laptop.shown()).toBe('Edited at night')
    expect(await laptop.lost()).toEqual([])
  })

  it('still uploads a daily reset nobody else edited', async () => {
    const { server, laptop } = await twoDevices()
    await laptop.edit('After reset', null)
    expect(await laptop.sync.run()).toBe(true)
    expect(server.names()).toEqual(['After reset'])
  })

  it('settles a save that another device beats by a moment', async () => {
    const { server, laptop, phone } = await twoDevices()
    await phone.edit('Phone', 9)
    await laptop.edit('Laptop', 10)
    server.beforeSave = async () => void (await phone.sync.run())
    expect(await laptop.sync.run()).toBe(true)
    expect(server.names()).toEqual(['Laptop'])
  })
})

describe('edits while syncing', () => {
  it('does not mistake its own upload for another device’s change', async () => {
    const { server, laptop } = await twoDevices()
    const open = await laptop.read()
    await laptop.edit('One', 9, { from: open })
    await laptop.sync.run()
    // The page store still holds the copy it loaded before the upload.
    await laptop.edit('Two', 10, { from: open })
    expect(await laptop.sync.run()).toBe(true)
    expect(server.names()).toEqual(['Two'])
    expect(await laptop.lost()).toEqual([])
  })

  it('uploads an edit made while the previous one was on its way', async () => {
    const { server, laptop } = await twoDevices()
    await laptop.edit('One', 9)
    server.beforeSave = () => laptop.edit('Two', 10)
    expect(await laptop.sync.run()).toBe(false)
    expect(laptop.statuses.at(-1)).toBe('saving')
    expect(await laptop.sync.run()).toBe(true)
    expect(server.names()).toEqual(['Two'])
  })

  it('notices a save built on a copy that a download replaced (BE-4.7)', async () => {
    const { laptop, phone } = await twoDevices()
    const open = await laptop.read()
    await phone.edit('Phone', 12)
    await phone.sync.run()
    await laptop.sync.run()
    const changed = vi.fn()
    laptop.store.onExternalChange(changed)

    // Only a reset, or an older edit: the download stays, and the page store is told.
    await laptop.edit('Reset', null, { from: open })
    await laptop.edit('Older', 11, { from: open })
    expect(await laptop.shown()).toBe('Phone')
    await vi.waitFor(() => expect(changed).toHaveBeenCalled())

    // A later edit wins, and the download is kept aside.
    await laptop.edit('Later', 13, { from: open })
    expect(await laptop.shown()).toBe('Later')
    expect(await laptop.lost()).toEqual(['Older', 'Phone'])
  })
})

describe('when the server can’t take it', () => {
  it('waits while offline, then uploads', async () => {
    const { server, laptop } = await twoDevices()
    server.offline = true
    await laptop.edit('Offline edit', 9)
    expect(await laptop.sync.run()).toBe(false)
    expect(laptop.statuses.at(-1)).toBe('offline')
    server.offline = false
    expect(await laptop.sync.run()).toBe(true)
    expect(server.names()).toEqual(['Offline edit'])
  })

  it('one refused page does not hold up the others', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { server, laptop } = await twoDevices()
    server.refuse.add(P)
    await laptop.edit('Too big', 9)
    await laptop.edit('Fine', 9, { id: 'page-2' })
    expect(await laptop.sync.run()).toBe(false)
    expect(laptop.statuses.at(-1)).toBe('failed')
    expect(server.names()).toEqual(['Start', 'Fine'])
  })

  it('never writes over a page from a newer app (BE-3.5)', async () => {
    const { server, laptop } = await twoDevices()
    Object.assign(server.rows.get(P)!, { unreadable: true, revision: 5 })
    await laptop.edit('Old app', 20)
    expect(await laptop.sync.run()).toBe(false)
    expect(laptop.statuses.at(-1)).toBe('outdated')
    expect(server.rows.get(P)).toMatchObject({ revision: 5, page: { name: 'Start' } })
  })
})

describe('deleted pages', () => {
  it('go from other devices, unless they were changed there', async () => {
    const { server, laptop, phone } = await twoDevices()
    Object.assign(server.rows.get(P)!, { deleted: true, revision: 2 })
    await phone.edit('Still using this', 9)
    await laptop.sync.run()
    expect(await laptop.shown()).toBeUndefined()
    await phone.sync.run()
    expect(server.rows.get(P)).toMatchObject({ deleted: false, page: { name: 'Still using this' } })
  })
})

describe('a page removed while open', () => {
  it('is not brought back by the daily reset, but is by an edit', async () => {
    const { server, phone } = await twoDevices()
    const open = await phone.read()
    Object.assign(server.rows.get(P)!, { deleted: true, revision: 2 })
    await phone.sync.run()
    await phone.edit('Reset', null, { from: open })
    expect(await phone.shown()).toBeUndefined()
    await phone.edit('Edited', 9, { from: open })
    expect(await phone.shown()).toBe('Edited')
  })
})

describe('the gallery wall', () => {
  const wall = (...adIds: string[]) => ({ week: '2026-W49', adIds })

  it('shares one wall: a swap beats this week’s automatic pick', async () => {
    const server = createFakeServer()
    const laptop = device(server)
    const phone = device(server)
    await laptop.store.save({ pages: [], settings: { galleryWall: wall('a') } })
    await phone.store.save({ pages: [], settings: { galleryWall: wall('b') } })
    await laptop.sync.run()
    await phone.sync.run()
    expect((await phone.store.wall()).wall).toEqual(wall('a'))

    await phone.store.save({ pages: [], settings: { galleryWall: wall('c') }, wallChosen: true })
    await phone.sync.run()
    await laptop.sync.run()
    expect((await laptop.store.wall()).wall).toEqual(wall('c'))
  })
})

describe('a new device (BE-4.3)', () => {
  it('downloads before anything is shown, and fails rather than pretend there is nothing', async () => {
    const { server } = await twoDevices()
    const tablet = device(server)
    server.offline = true
    await expect(tablet.sync.prepare()).rejects.toThrow()
    server.offline = false
    await tablet.sync.prepare()
    expect(await tablet.shown()).toBe('Start')
  })

  it('accepts an account with no pages, and doesn’t need the network with pages here', async () => {
    const server = createFakeServer()
    await device(server).sync.prepare()
    const { server: other, laptop } = await twoDevices()
    other.offline = true
    await laptop.sync.prepare()
  })
})

describe('clearing at sign-out (BE-5.3)', () => {
  it('refuses while anything is not uploaded', async () => {
    const { laptop } = await twoDevices()
    await laptop.edit('Unsent', 9)
    expect(await laptop.store.clearIfUploaded()).toBe(false)
    expect(await laptop.shown()).toBe('Unsent')
    await laptop.store.save({ pages: [], settings: { galleryWall: { week: '2026-W49', adIds: [] } }, wallChosen: true })
    await laptop.sync.run()
    expect(await laptop.store.clearIfUploaded()).toBe(true)
    expect(await laptop.store.load()).toEqual({ pages: [], settings: {}, skipped: 0 })
  })
})
