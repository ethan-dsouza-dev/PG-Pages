import type { SupabaseClient } from '@supabase/supabase-js'
import { isSavedGalleryWall } from '../../domain/galleryWall'
import { isPGPage } from '../../domain/storedPage'
import { PAGE_FORMAT } from '../../domain/sync'
import { SyncError, type RemotePages } from './types'

const TIMEOUT_MS = 30_000
const UNIQUE_VIOLATION = '23505'

type Failure = { message: string; code?: string }

/** One account's pages in Supabase (specs/backend-functionality.md §3). */
export function createSupabasePages(client: SupabaseClient, userId: string): RemotePages {
  /**
   * The signed-in account can change while a request is being prepared. Each
   * request carries a token checked to be this account's, so one person's pages
   * can never be saved to another's.
   */
  const token = async (): Promise<string> => {
    if (navigator.onLine === false) throw new SyncError('offline', 'No network')
    const { data, error } = await client.auth.getSession()
    if (!data.session) throw new SyncError('offline', error?.message ?? 'No session')
    if (data.session.user.id !== userId) throw new SyncError('refused', 'Another account is signed in')
    return `Bearer ${data.session.access_token}`
  }

  /** Turns a failed request into a `SyncError`. Status 0 means the server was never reached. */
  const check = (error: Failure | null, status: number) => {
    if (!error) return
    throw new SyncError(status === 0 || status >= 500 ? 'offline' : 'refused', `${error.code ?? status}: ${error.message}`)
  }
  const timeout = () => AbortSignal.timeout(TIMEOUT_MS)

  return {
    async list() {
      const auth = await token()
      const { data, error, status } = await client
        .from('pages').select('id, revision, deleted_at').setHeader('Authorization', auth).abortSignal(timeout())
      check(error, status)
      return (data ?? []).map((row) => ({ id: row.id as string, revision: row.revision as number, deleted: row.deleted_at !== null }))
    },

    async fetch(id) {
      const auth = await token()
      const { data, error, status } = await client
        .from('pages').select('page, sort_order, format, revision, edited_at').eq('id', id).is('deleted_at', null)
        .setHeader('Authorization', auth).abortSignal(timeout())
      check(error, status)
      const row = data?.[0]
      if (!row) return null
      const page: unknown = row.page
      if (row.format > PAGE_FORMAT || !isPGPage(page) || page.id !== id) return 'unreadable'
      return { id, page, order: row.sort_order as number, revision: row.revision as number, editedAt: row.edited_at as string }
    },

    async save(row, baseRevision) {
      const auth = await token()
      const values = {
        page: row.page,
        sort_order: row.order,
        format: PAGE_FORMAT,
        edited_at: row.editedAt ?? row.updatedAt,
      }
      const request =
        baseRevision === undefined
          ? client.from('pages').insert({ id: row.id, ...values })
          : client.from('pages').update({ ...values, deleted_at: null }).eq('id', row.id).eq('revision', baseRevision)
      const { data, error, status } = await request
        .select('revision, edited_at').setHeader('Authorization', auth).abortSignal(timeout())
      if (error?.code === UNIQUE_VIOLATION) return 'conflict'
      check(error, status)
      const saved = data?.[0]
      return saved ? { revision: saved.revision as number, editedAt: saved.edited_at as string } : 'conflict'
    },

    async wall() {
      const auth = await token()
      const { data, error, status } = await client
        .from('user_settings').select('gallery_wall').setHeader('Authorization', auth).abortSignal(timeout())
      check(error, status)
      const wall: unknown = data?.[0]?.gallery_wall
      return isSavedGalleryWall(wall) ? wall : null
    },

    async saveWall(wall) {
      const auth = await token()
      const { error, status } = await client
        .from('user_settings').upsert({ gallery_wall: wall }, { onConflict: 'user_id' })
        .setHeader('Authorization', auth).abortSignal(timeout())
      check(error, status)
    },
  }
}
