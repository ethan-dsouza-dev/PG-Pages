import type { SavedGalleryWall } from '../../domain/galleryWall'
import type { PGPage } from '../../domain/types'
import type { StoredPage } from '../persistence/types'

/** A saved page with what sync needs to know about it. */
export type SyncRow = StoredPage & {
  /** The server revision this copy is based on. Absent until first uploaded or downloaded (BE-4.4). */
  revision?: number
  /** Has changes the server doesn't. Absent on rows from before sync, which were never uploaded. */
  waiting?: boolean
  /** The edit time last agreed with the server. A different `editedAt` means there are edits to lose. */
  syncedEditedAt?: string
  /** Counts saves, so an upload can tell whether the page changed while it was on its way. */
  saves?: number
}

/** A page as the server has it. */
export type RemotePage = {
  id: string
  page: PGPage
  order: number
  revision: number
  editedAt: string
}

export type RemoteEntry = { id: string; revision: number; deleted: boolean }

/** The local side of sync: the account's own database. */
export interface SyncStore {
  rows(): Promise<SyncRow[]>
  /** Takes in a newer server copy, settling a conflict if this device has changes too. */
  receive(remote: RemotePage): Promise<void>
  /** Drops a page another device deleted, unless this device has changes to it. */
  receiveDeletion(id: string, revision: number): Promise<void>
  /** Records that the save numbered `saves` is on the server. */
  uploaded(id: string, saves: number, result: { revision: number; editedAt: string }): Promise<void>
  /** The server no longer has this page: upload it again as new. */
  forgetServerCopy(id: string): Promise<void>
  wall(): Promise<{ wall?: SavedGalleryWall; chosen: boolean }>
  receiveWall(wall: SavedGalleryWall): Promise<void>
  wallUploaded(wall: SavedGalleryWall): Promise<void>
  /** Fires after this tab saved something. Returns an unsubscribe function. */
  onSaved(listener: () => void): () => void
  /** Empties the database, but only if the server has everything in it (BE-5.3). Says whether it did. */
  clearIfUploaded(): Promise<boolean>
  /** Closes and removes the database. Only after `clearIfUploaded`. */
  destroy(): Promise<void>
}

/** Why the server couldn't be used. Sync tries again later either way. */
export class SyncError extends Error {
  readonly kind: 'offline' | 'refused'
  constructor(kind: 'offline' | 'refused', message: string) {
    super(message)
    this.name = 'SyncError'
    this.kind = kind
  }
}

/** The server side of sync, for one account. Methods reject with a `SyncError`. */
export interface RemotePages {
  list(): Promise<RemoteEntry[]>
  /** Null when the page is gone; 'unreadable' when a newer app wrote it, or it is damaged (BE-3.5). */
  fetch(id: string): Promise<RemotePage | 'unreadable' | null>
  /** Saves over `baseRevision`, or adds the page when there is none. 'conflict' when another device got there first. */
  save(row: SyncRow, baseRevision: number | undefined): Promise<{ revision: number; editedAt: string } | 'conflict'>
  wall(): Promise<SavedGalleryWall | null>
  saveWall(wall: SavedGalleryWall): Promise<void>
}
