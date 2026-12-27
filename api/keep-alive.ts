/*
 * GET /api/keep-alive, called once a day by Vercel Cron (vercel.json).
 * Supabase pauses free projects after about a week of low activity, so this
 * makes a few small database requests (specs/backend-functionality.md BE-6.3).
 * Every file in this folder becomes a public address; keep tests in tests/.
 */
const REQUESTS = 3
const TIMEOUT_MS = 8000

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim()
  // Without this check, a missing secret would make "Bearer undefined" the password.
  if (!secret) return Response.json({ error: 'CRON_SECRET is not set' }, { status: 500 })
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Not allowed' }, { status: 401 })
  }

  const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url || !key) return Response.json({ error: 'Supabase is not configured' }, { status: 500 })

  try {
    for (let i = 0; i < REQUESTS; i++) {
      const response = await fetch(`${url}/rest/v1/rpc/keep_alive`, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${await response.text()}`)
    }
  } catch (error) {
    // A failing status shows up as an error in Vercel's cron log.
    console.error('[keep-alive] Failed', error)
    return Response.json({ error: 'Could not reach the database' }, { status: 502 })
  }
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
