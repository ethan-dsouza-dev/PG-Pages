import { Dexie, type EntityTable } from 'dexie'
import { isSavedGalleryWall } from '../../domain/galleryWall'
import { isHourRange, isPGPage } from '../../domain/storedPage'
import { FULL_DAY_HOURS } from '../../domain/timeline'
import type { LoadedData, PageRepository, SaveChange, Settings, SettingKey, StoredPage } from './types'

/** IndexedDB database name (LS-2.1). Also names the cross-tab channel (LS-7.2). */
export const DB_NAME = 'pg-pages'

/** `showFullDay` is the old "Show 24 hours" checkbox; it is read, never written (LS-5.1). */
type SettingRow = { key: SettingKey | 'showFullDay'; value: unknown }

type PGPagesDB = Dexie & {
  pages: EntityTable<StoredPage, 'id'>
  settings: EntityTable<SettingRow, 'key'>
}

function openDatabase(name: string): PGPagesDB {
  const db = new Dexie(name) as PGPagesDB
  // LS-2.3: each change to the stored shape adds a new version with its upgrade.
  db.version(1).stores({
    pages: 'id, order',
    settings: 'key',
  })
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

/** A `PageRepository` on IndexedDB through Dexie (LS-2). */
export function createDexieRepository(name = DB_NAME): PageRepository {
  const db = openDatabase(name)
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null

  return {
    async load(): Promise<LoadedData> {
      return db.transaction('r', db.pages, db.settings, async () => {
        const rows: unknown[] = await db.pages.orderBy('order').toArray()
        const pages: StoredPage[] = []
        let skipped = 0
        for (const row of rows) {
          // LS-3.6: skip it and leave the row in storage, untouched.
          if (isStoredPage(row)) pages.push(row)
          else {
            skipped++
            console.error('[local save] Skipped an unreadable saved page', row)
          }
        }
        pages.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
        return { pages, skipped, settings: readSettings(await db.settings.toArray()) }
      })
    },

    async save({ pages, settings }: SaveChange): Promise<void> {
      const settingRows = Object.entries(settings).map(([key, value]) => ({ key: key as SettingKey, value }))
      if (pages.length === 0 && settingRows.length === 0) return
      await db.transaction('rw', db.pages, db.settings, async () => {
        if (pages.length) await db.pages.bulkPut(pages)
        if (settingRows.length) await db.settings.bulkPut(settingRows)
      })
      channel?.postMessage('saved')
    },

    onExternalChange(listener) {
      if (!channel) return () => {}
      const onMessage = () => listener()
      channel.addEventListener('message', onMessage)
      return () => channel.removeEventListener('message', onMessage)
    },
  }
}
