import type { SavedGalleryWall } from '../../domain/galleryWall'
import type { PGPage } from '../../domain/types'
import { SyncError, type RemotePages } from './types'

type ServerRow = { page: PGPage; order: number; revision: number; editedAt: string; deleted: boolean; unreadable?: boolean }

/** An in-memory server for tests, with the same rules as the database. `remote` is one account's connection to it. */
export function createFakeServer() {
  const rows = new Map<string, ServerRow>()
  const server = {
    rows,
    wall: null as SavedGalleryWall | null,
    offline: false,
    /** Page ids the server won't accept, like one over the size limit. */
    refuse: new Set<string>(),
    /** Runs just before a save lands, to simulate another device or an edit meanwhile. */
    beforeSave: null as (() => Promise<void> | void) | null,
    fetches: 0,
    names: () => [...rows.values()].map((r) => r.page.name),
  }
  const reach = () => {
    if (server.offline) throw new SyncError('offline', 'No network')
  }
  const remote: RemotePages = {
    async list() {
      reach()
      return [...rows].map(([id, { revision, deleted }]) => ({ id, revision, deleted }))
    },
    async fetch(id) {
      reach()
      server.fetches++
      const row = rows.get(id)
      if (!row || row.deleted) return null
      if (row.unreadable) return 'unreadable'
      return structuredClone({ id, page: row.page, order: row.order, revision: row.revision, editedAt: row.editedAt })
    },
    async save(row, baseRevision) {
      reach()
      const hook = server.beforeSave
      server.beforeSave = null
      await hook?.()
      if (server.refuse.has(row.id)) throw new SyncError('refused', '23514: too big')
      const existing = rows.get(row.id)
      if (existing?.revision !== baseRevision) return 'conflict'
      const saved = {
        page: structuredClone(row.page),
        order: row.order,
        revision: (baseRevision ?? 0) + 1,
        // The database writes times its own way.
        editedAt: (row.editedAt ?? row.updatedAt).replace('Z', '+00:00'),
        deleted: false,
      }
      rows.set(row.id, saved)
      return { revision: saved.revision, editedAt: saved.editedAt }
    },
    async wall() {
      reach()
      return server.wall
    },
    async saveWall(wall) {
      reach()
      server.wall = wall
    },
  }
  return Object.assign(server, { remote })
}
