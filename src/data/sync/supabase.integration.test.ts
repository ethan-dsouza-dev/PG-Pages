import 'fake-indexeddb/auto'
import { createClient } from '@supabase/supabase-js'
import { Dexie } from 'dexie'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { deleteAccount } from '../supabaseClient'
import { createMockPage } from '../mock/pgPage'
import { createDexieRepository } from '../persistence/dexieRepository'
import { createSupabasePages } from './supabasePages'
import { createSync } from './syncEngine'

/*
 * Sync against a real, local Supabase: `npm run sync:start`, then `npm run test:sync`.
 * Skipped without one. Never runs against a hosted project, since it creates accounts.
 */
const url = import.meta.env.VITE_TEST_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_TEST_SUPABASE_KEY as string | undefined
const local = url !== undefined && ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)

const names: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(names.splice(0).map((n) => Dexie.delete(n)))
})

async function account() {
  const client = createClient(url!, key!, { auth: { persistSession: false } })
  const { data, error } = await client.auth.signUp({ email: `${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() })
  if (error || !data.user) throw error ?? new Error('No user')
  const userId = data.user.id
  const device = () => {
    const name = `integration-${crypto.randomUUID()}`
    names.push(name)
    const store = createDexieRepository(name)
    const remote = createSupabasePages(client, userId)
    const sync = createSync({ store, remote })
    const load = async (id: string) => (await store.load()).pages.find((p) => p.id === id)
    const edit = async (id: string, pageName: string, editedAt: string | undefined) => {
      const row = await load(id)
      const page = { ...(row?.page ?? createMockPage(new Date(), 'UTC')), id, name: pageName }
      await store.save({ pages: [{ id, page, order: 0, updatedAt: new Date().toISOString(), editedAt, lineage: row?.lineage }], settings: {} })
    }
    return { store, remote, sync, edit, load, shown: async (id: string) => (await load(id))?.page.name }
  }
  return { client, userId, device }
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

describe.skipIf(!local || !key)('sync with a real database', () => {
  let ada: Awaited<ReturnType<typeof account>>
  let bob: Awaited<ReturnType<typeof account>>
  beforeAll(async () => {
    ;[ada, bob] = await Promise.all([account(), account()])
  })

  it('carries a full page between devices unchanged, and settles conflicts', async () => {
    const id = crypto.randomUUID()
    const laptop = ada.device()
    const phone = ada.device()
    await laptop.edit(id, 'Start', ago(60))
    expect(await laptop.sync.run()).toBe(true)
    await phone.sync.prepare()
    expect((await phone.load(id))?.page).toEqual((await laptop.load(id))?.page)

    // Both edit; the phone's is later, though the laptop syncs last.
    await phone.edit(id, 'Phone', ago(10))
    await laptop.edit(id, 'Laptop', ago(20))
    expect(await phone.sync.run()).toBe(true)
    expect(await laptop.sync.run()).toBe(true)
    expect(await laptop.shown(id)).toBe('Phone')

    // The laptop's morning reset doesn't beat an edit from the night before.
    await phone.edit(id, 'Night', ago(5))
    expect(await phone.sync.run()).toBe(true)
    await laptop.edit(id, 'Phone', undefined)
    expect(await laptop.sync.run()).toBe(true)
    expect(await laptop.shown(id)).toBe('Night')
  })

  it('reports a stale revision and a taken id as conflicts', async () => {
    const id = crypto.randomUUID()
    const { edit, store, remote } = ada.device()
    await edit(id, 'One', ago(3))
    const [row] = await store.rows()
    expect(await remote.save(row, undefined)).toMatchObject({ revision: 1 })
    expect(await remote.save(row, undefined)).toBe('conflict')
    expect(await remote.save(row, 1)).toMatchObject({ revision: 2 })
    expect(await remote.save(row, 1)).toBe('conflict')
  })

  it('corrects a clock that runs ahead', async () => {
    const id = crypto.randomUUID()
    const { edit, sync, load } = ada.device()
    await edit(id, 'From the future', ago(-600))
    expect(await sync.run()).toBe(true)
    expect(Date.parse((await load(id))!.editedAt!)).toBeLessThan(Date.now() + 60_000)
  })

  it('removes a page deleted elsewhere, and restores one edited here since', async () => {
    const [gone, kept] = [crypto.randomUUID(), crypto.randomUUID()]
    const laptop = ada.device()
    await laptop.edit(gone, 'Gone', ago(9))
    await laptop.edit(kept, 'Kept', ago(9))
    await laptop.sync.run()
    const { error } = await ada.client.from('pages').update({ deleted_at: new Date().toISOString() }).in('id', [gone, kept])
    expect(error).toBeNull()
    await laptop.edit(kept, 'Kept, edited', ago(1))
    expect(await laptop.sync.run()).toBe(true)
    expect([await laptop.shown(gone), await laptop.shown(kept)]).toEqual([undefined, 'Kept, edited'])
    const other = ada.device()
    await other.sync.run()
    expect([await other.shown(gone), await other.shown(kept)]).toEqual([undefined, 'Kept, edited'])
  })

  it('shares the gallery wall, first save and later ones', async () => {
    const { remote } = ada.device()
    expect(await remote.wall()).toBeNull()
    await remote.saveWall({ week: '2026-W52', adIds: ['a'] })
    await remote.saveWall({ week: '2026-W52', adIds: ['b'] })
    expect(await remote.wall()).toEqual({ week: '2026-W52', adIds: ['b'] })
  })

  it('keeps accounts apart, even if another one is signed in mid-sync', async () => {
    const id = crypto.randomUUID()
    const laptop = ada.device()
    await laptop.edit(id, 'Private', ago(2))
    await laptop.sync.run()
    const { store, sync } = bob.device()
    await sync.prepare()
    expect((await store.load()).pages).toEqual([])

    vi.spyOn(console, 'error').mockImplementation(() => {})
    const crossed = createSync({ store: laptop.store, remote: createSupabasePages(bob.client, ada.userId) })
    await laptop.edit(id, 'Must not reach Bob', ago(1))
    expect(await crossed.run()).toBe(false)
    expect((await bob.client.from('pages').select('id')).data).toEqual([])
  })

  it('deletes an account with its pages, twice without complaint, and nobody else’s (BE-5.4)', async () => {
    const [cat, dan] = await Promise.all([account(), account()])
    for (const person of [cat, dan]) {
      const { edit, sync } = person.device()
      await edit(crypto.randomUUID(), 'Mine', ago(1))
      expect(await sync.run()).toBe(true)
    }
    await deleteAccount(cat.client)
    await deleteAccount(cat.client)
    expect((await cat.client.from('pages').select('id')).data).toEqual([])
    expect((await cat.client.auth.getUser()).data.user).toBeNull()
    expect((await dan.client.from('pages').select('id')).data).toHaveLength(1)
  })

  it('lets a signed-out caller keep the project awake, and nothing more (BE-6.3)', async () => {
    const visitor = createClient(url!, key!, { auth: { persistSession: false, storageKey: 'visitor' } })
    expect((await visitor.rpc('keep_alive')).error).toBeNull()
    await expect(deleteAccount(visitor)).rejects.toThrow('42501')
  })
})
