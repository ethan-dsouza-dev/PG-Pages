import type { SavedGalleryWall } from '../../domain/galleryWall'
import type { HourRange, PGPage } from '../../domain/types'

/** One saved PG Page (LS-2.2). */
export type StoredPage = {
  id: string
  page: PGPage
  /** Position in "Other PG Pages" (LS-3.3). */
  order: number
  /** ISO instant of the last save of this page (LS-8.1). */
  updatedAt: string
  /**
   * ISO instant of the user's last edit; decides conflicts (BE-4.5). Left out of
   * a save when only the daily reset changed the page, which keeps the stored one.
   */
  editedAt?: string
  /**
   * Which downloaded copy this page grew from. Hand back what `load` gave, so a
   * save built on a copy that has since been replaced is noticed (BE-4.7).
   */
  lineage?: string
}

/** Per-browser settings (LS-1, LS-5). */
export type Settings = {
  activePageId: string
  /** The hours the day sheet shows (LS-5.1). */
  dayHours: HourRange
  galleryWall: SavedGalleryWall
}

export type SettingKey = keyof Settings

/** Everything read on start. Pages are in `order`; unreadable rows are already left out (LS-3.6). */
export type LoadedData = {
  pages: StoredPage[]
  settings: Partial<Settings>
  /** How many saved pages could not be read and were left out. */
  skipped: number
}

export type SaveChange = {
  pages: StoredPage[]
  settings: Partial<Settings>
  /** The user swapped an ad, so this wall is a choice to upload, not just this week's pick. */
  wallChosen?: boolean
}

/**
 * Where PG Pages are kept (LS-8.3). The store talks only to this, so a
 * Supabase-backed or syncing repository can replace the Dexie one later.
 */
export interface PageRepository {
  /** Pages in order, plus settings. Rejects only if storage can't be read at all (LS-6.2). */
  load(): Promise<LoadedData>
  /** Writes these pages and settings in one transaction (LS-4.3). */
  save(change: SaveChange): Promise<void>
  /** Fires when saved data changed other than by `save`: another tab (LS-7.2) or a download (BE-4). Returns an unsubscribe function. */
  onExternalChange(listener: () => void): () => void
}
