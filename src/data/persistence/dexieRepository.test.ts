import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMockPage } from '../mock/pgPage'
import { createDexieRepository } from './dexieRepository'
import type { StoredPage } from './types'

let dbCount = 0
const names: string[] = []
const freshName = () => {
  const name = `pg-pages-test-${++dbCount}`
  names.push(name)
  return name
}

afterEach(async () => {
  await Promise.all(names.splice(0).map((n) => Dexie.delete(n)))
})

const stored = (id: string, order: number): StoredPage => ({
  id,
  page: { ...createMockPage(new Date('2026-12-03T10:00:00Z'), 'UTC'), id },
  order,
  updatedAt: '2026-12-03T10:00:00.000Z',
})

describe('createDexieRepository', () => {
  it('starts empty', async () => {
    const repo = createDexieRepository(freshName())
    expect(await repo.load()).toEqual({ pages: [], settings: {}, skipped: 0 })
  })

  it('round-trips pages in order, and settings', async () => {
    const name = freshName()
    const wall = { week: '2026-W49', adIds: ['x', 'y', 'z'] }
    await createDexieRepository(name).save({
      pages: [stored('b', 1), stored('a', 0)],
      settings: { activePageId: 'b', showFullDay: true, galleryWall: wall },
    })

    const loaded = await createDexieRepository(name).load()
    expect(loaded.pages.map((p) => p.id)).toEqual(['a', 'b'])
    expect(loaded.pages[1]).toEqual(stored('b', 1))
    expect(loaded.settings).toEqual({ activePageId: 'b', showFullDay: true, galleryWall: wall })
  })

  it('skips an unreadable page and leaves it in storage', async () => {
    const name = freshName()
    const repo = createDexieRepository(name)
    await repo.save({ pages: [stored('good', 0)], settings: {} })
    const raw = new Dexie(name)
    raw.version(1).stores({ pages: 'id, order', settings: 'key' })
    await raw.table('pages').put({ id: 'bad', order: 1, page: { id: 'bad', tasks: 'nope' } })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})

    const loaded = await repo.load()

    expect(loaded.pages.map((p) => p.id)).toEqual(['good'])
    expect(loaded.skipped).toBe(1)
    expect(await raw.table('pages').get('bad')).toBeDefined()
    expect(error).toHaveBeenCalled()
    raw.close()
    error.mockRestore()
  })

  it('writes nothing for an empty change', async () => {
    const repo = createDexieRepository(freshName())
    await repo.save({ pages: [], settings: {} })
    expect((await repo.load()).pages).toEqual([])
  })
})
