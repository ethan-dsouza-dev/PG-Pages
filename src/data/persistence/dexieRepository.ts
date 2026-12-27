import { Dexie, type EntityTable } from 'dexie'
import { isSavedGalleryWall } from '../../domain/galleryWall'
import { isHourRange, isPGPage } from '../../domain/storedPage'
import { localWins, sameInstant } from '../../domain/sync'
import { FULL_DAY_HOURS } from '../../domain/timeline'
import type { SyncRow, SyncStore } from '../sync/types'
import type { LoadedData, PageRepository, SaveChange, Settings, SettingKey, StoredPage } from './types'

/** IndexedDB database name (LS-2.1). Also names the cross-tab channel (LS-7.2). */
export const DB_NAME = 'pg-pages'

/** `showFullDay` is the old "Show 24 hours" checkbox; it is read, never written (LS-5.1). */
type SettingRow = { key: SettingKey | 'showFullDay' | typeof WALL_CHOSEN; value: unknown }

/** Set while the user's ad swap has yet to be uploaded. */
const WALL_CHOSEN = 'galleryWallChosen'

/** The copy that lost a conflict, kept so nothing vanishes without trace (BE-4.5). */
type LostCopy = { key?: number; id: string; at: string; copy: unknown }
const KEEP_LOST_MS = 30 * 24 * 60 * 60 * 1000

type PGPagesDB = Dexie & {
  pages: EntityTable<SyncRow, 'id'>
  settings: EntityTable<SettingRow, 'key'>
  lost: EntityTable<LostCopy, 'key'>
}

function openDatabase(name: string): PGPagesDB {
  const db = new Dexie(name) as PGPagesDB
  // LS-2.3: each change to the stored shape adds a new version with its upgrade.
  db.version(1).stores({
    pages: 'id, order',
    settings: 'key',
  })
  db.version(2).stores({ lost: '++key, at' })
  return db
}

function isStoredPage(row: unknown): row is StoredPage {
  if (typeof row !== 'object' || row === null) return false
  const r = row as Record<string, unknown>
  return typeof r.id === 'string' && typeof r.order === 'number' && isPGPage(r.page) && r.page.id === r.id
}

/** Keeps only settings whose value has the right type. */
function readSettings(rows: SettingRow[]): Partial<Settings> {
  const settings: Partial<Settings> = {}
  let hadFullDay = false
  for (const { key, value } of rows) {
    if (key === 'activePageId' && typeof value === 'string') settings.activePageId = value
    else if (key === 'dayHours' && isHourRange(value)) settings.dayHours = value
    else if (key === 'showFullDay') hadFullDay = value === true
    else if (key === 'galleryWall' && isSavedGalleryWall(value)) settings.galleryWall = value
  }
  if (hadFullDay && !settings.dayHours) settings.dayHours = FULL_DAY_HOURS
  return settings
}

/** A row that the server is missing something of. Rows from before sync have no `waiting`. */
export const isWaiting = (row: SyncRow) => row.waiting ?? row.revision === undefined

/** What the page store gets to see of a row. */
const toStored = ({ id, page, order, updatedAt, editedAt, lineage }: SyncRow): StoredPage => ({
  id,
  page,
  order,
  updatedAt,
  ...(editedAt === undefined ? {} : { editedAt }),
  ...(lineage === undefined ? {} : { lineage }),
})

/** An account's saved pages on IndexedDB through Dexie (LS-2), and the local side of sync (BE-4). */
export function createDexieRepository(name = DB_NAME): PageRepository & SyncStore {
  const db = openDatabase(name)
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null
  const changed = new Set<() => void>()
  const saved = new Set<() => void>()
  let pruned = false

  /** Tells this tab and the others that saved data changed underneath them. */
  const announce = () => {
    channel?.postMessage('saved')
    changed.forEach((listener) => listener())
  }
  const listen = (listeners: Set<() => void>, listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  /** Must run inside a transaction that includes `lost`. */
  const keepLost = (id: string, copy: unknown) => db.lost.add({ id, at: new Date().toISOString(), copy })

  return {
    async load(): Promise<LoadedData> {
      if (!pruned) {
        pruned = true
        void db.lost.where('at').below(new Date(Date.now() - KEEP_LOST_MS).toISOString()).delete().catch(() => {})
      }
      return db.transaction('r', db.pages, db.settings, async () => {
        const rows: unknown[] = await db.pages.orderBy('order').toArray()
        const pages: StoredPage[] = []
        let skipped = 0
        for (const row of rows) {
          // LS-3.6: skip it and leave the row in storage, untouched.
          if (isStoredPage(row)) pages.push(toStored(row))
          else {
            skipped++
            console.error('[local save] Skipped an unreadable saved page', row)
          }
        }
        pages.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
        return { pages, skipped, settings: readSettings(await db.settings.toArray()) }
      })
    },

    async save({ pages, settings, wallChosen }: SaveChange): Promise<void> {
      const settingRows: SettingRow[] = Object.entries(settings).map(([key, value]) => ({ key: key as SettingKey, value }))
      if (wallChosen) settingRows.push({ key: WALL_CHOSEN, value: true })
      if (pages.length === 0 && settingRows.length === 0) return

      let replaced = false
      await db.transaction('rw', db.pages, db.settings, db.lost, async () => {
        for (const page of pages) {
          const row = await db.pages.get(page.id)
          if (!row && page.lineage && !page.editedAt) {
            // Deleted on another device, or cleared by a sign-out in another tab: a daily reset must not bring it back.
            replaced = true
            continue
          }
          if (row && row.lineage !== page.lineage) {
            // BE-4.7: a download replaced the copy this save was built on.
            if (!localWins(page.editedAt, row.editedAt)) {
              if (page.editedAt) await keepLost(page.id, page)
              replaced = true
              continue
            }
            await keepLost(page.id, row)
            replaced = true
          }
          await db.pages.put({
            ...toStored(page),
            editedAt: page.editedAt ?? row?.editedAt,
            lineage: row?.lineage,
            revision: row?.revision,
            syncedEditedAt: row?.syncedEditedAt,
            waiting: true,
            saves: (row?.saves ?? 0) + 1,
          })
        }
        if (settingRows.length) await db.settings.bulkPut(settingRows)
      })
      channel?.postMessage('saved')
      // The page store is showing, or building on, a copy that is no longer the saved one.
      if (replaced) queueMicrotask(() => changed.forEach((listener) => listener()))
      saved.forEach((listener) => listener())
    },

    onExternalChange(listener) {
      const stop = listen(changed, listener)
      if (!channel) return stop
      const onMessage = () => listener()
      channel.addEventListener('message', onMessage)
      return () => {
        stop()
        channel.removeEventListener('message', onMessage)
      }
    },

    onSaved: (listener) => listen(saved, listener),

    rows: () => db.pages.toArray(),

    async receive(remote) {
      const took = await db.transaction('rw', db.pages, db.lost, async () => {
        const row = await db.pages.get(remote.id)
        if (row?.revision !== undefined && row.revision >= remote.revision) return false

        if (row && isWaiting(row)) {
          const editedAt = row.editedAt ?? row.updatedAt
          if (localWins(editedAt, remote.editedAt)) {
            // Ours is later: keep it, and upload it over the copy we now know of.
            await keepLost(remote.id, remote)
            await db.pages.put({ ...row, revision: remote.revision, syncedEditedAt: remote.editedAt })
            return false
          }
          const hasOwnEdits = !sameInstant(editedAt, row.syncedEditedAt) && !sameInstant(editedAt, remote.editedAt)
          if (hasOwnEdits) await keepLost(remote.id, row)
        }
        await db.pages.put({
          id: remote.id,
          page: remote.page,
          order: remote.order,
          updatedAt: new Date().toISOString(),
          editedAt: remote.editedAt,
          syncedEditedAt: remote.editedAt,
          lineage: crypto.randomUUID(),
          revision: remote.revision,
          waiting: false,
          saves: row?.saves ?? 0,
        })
        return true
      })
      if (took) announce()
    },

    async receiveDeletion(id, revision) {
      const removed = await db.transaction('rw', db.pages, async () => {
        const row = await db.pages.get(id)
        if (!row) return false
        if (isWaiting(row)) {
          // Changed here since: keep it, and bring it back on the server.
          await db.pages.put({ ...row, revision })
          return false
        }
        await db.pages.delete(id)
        return true
      })
      if (removed) announce()
    },

    async uploaded(id, saves, { revision, editedAt }) {
      await db.transaction('rw', db.pages, async () => {
        const row = await db.pages.get(id)
        if (!row) return
        const unchanged = (row.saves ?? 0) === saves
        await db.pages.put({
          ...row,
          revision,
          syncedEditedAt: editedAt,
          // The server corrects a clock that runs ahead; take its word unless there are newer edits.
          ...(unchanged ? { waiting: false, editedAt } : { waiting: true }),
        })
      })
    },

    async forgetServerCopy(id) {
      await db.transaction('rw', db.pages, async () => {
        const row = await db.pages.get(id)
        if (row) await db.pages.put({ ...row, revision: undefined, waiting: true })
      })
    },

    async wall() {
      const [wall, chosen] = await db.settings.bulkGet(['galleryWall', WALL_CHOSEN])
      return { wall: isSavedGalleryWall(wall?.value) ? wall.value : undefined, chosen: chosen?.value === true }
    },

    async receiveWall(wall) {
      const took = await db.transaction('rw', db.settings, async () => {
        if ((await db.settings.get(WALL_CHOSEN))?.value === true) return false
        await db.settings.put({ key: 'galleryWall', value: wall })
        return true
      })
      if (took) announce()
    },

    async wallUploaded(wall) {
      await db.transaction('rw', db.settings, async () => {
        const now = (await db.settings.get('galleryWall'))?.value
        if (JSON.stringify(now) === JSON.stringify(wall)) await db.settings.delete(WALL_CHOSEN)
      })
    },

    clearIfUploaded: () =>
      db.transaction('rw', db.pages, db.settings, db.lost, async () => {
        const rows = await db.pages.toArray()
        const chosen = (await db.settings.get(WALL_CHOSEN))?.value === true
        if (chosen || rows.some(isWaiting)) return false
        await Promise.all([db.pages.clear(), db.settings.clear(), db.lost.clear()])
        return true
      }),

    async destroy() {
      channel?.close()
      await db.delete()
    },
  }
}
