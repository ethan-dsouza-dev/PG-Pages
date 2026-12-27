import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../api/keep-alive.ts'

const call = (authorization?: string) =>
  GET(new Request('https://example.com/api/keep-alive', { headers: authorization ? { authorization } : {} }))

describe('GET /api/keep-alive', () => {
  const database = vi.fn<typeof fetch>()
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', 'test-secret')
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co/')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
    database.mockReset().mockImplementation(async () => Response.json('2026-12-28T09:00:00Z'))
    vi.stubGlobal('fetch', database)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('makes a few database requests', async () => {
    expect((await call('Bearer test-secret')).status).toBe(200)
    expect(database).toHaveBeenCalledTimes(3)
    expect(database.mock.calls[0][0]).toBe('https://project.supabase.co/rest/v1/rpc/keep_alive')
  })

  it('refuses callers without the secret', async () => {
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
    expect(database).not.toHaveBeenCalled()
  })

  it('refuses everyone while the secret is not set', async () => {
    vi.stubEnv('CRON_SECRET', '')
    expect((await call('Bearer undefined')).status).toBe(500)
    expect((await call('Bearer ')).status).toBe(500)
    expect(database).not.toHaveBeenCalled()
  })

  it('reports a database that refuses or can’t be reached', async () => {
    database.mockResolvedValueOnce(new Response('paused', { status: 540 }))
    expect((await call('Bearer test-secret')).status).toBe(502)
    database.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await call('Bearer test-secret')).status).toBe(502)
  })
})
