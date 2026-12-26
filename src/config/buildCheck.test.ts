import { describe, expect, it } from 'vitest'
import { buildProblem } from './buildCheck'

const SUPABASE = {
  VITE_SUPABASE_URL: 'https://abc123.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
}

describe('buildProblem', () => {
  it('allows local and preview builds with sign-in off', () => {
    expect(buildProblem({})).toBeNull()
    expect(buildProblem({ VERCEL_ENV: 'preview' })).toBeNull()
    expect(buildProblem({ VERCEL_ENV: 'preview', VITE_AUTH_ENABLED: 'false', ...SUPABASE })).toBeNull()
  })

  it('allows any build with real sign-in', () => {
    for (const VERCEL_ENV of [undefined, 'preview', 'production']) {
      expect(buildProblem({ VERCEL_ENV, VITE_AUTH_ENABLED: 'true', ...SUPABASE })).toBeNull()
    }
  })

  it('refuses a live build without sign-in', () => {
    for (const VITE_AUTH_ENABLED of [undefined, '', 'false', 'maybe']) {
      expect(buildProblem({ VERCEL_ENV: 'production', VITE_AUTH_ENABLED, ...SUPABASE })).toMatch(/requires sign-in/)
    }
  })

  it('refuses any build that would ship the simulated sign-in', () => {
    for (const VERCEL_ENV of [undefined, 'preview', 'production']) {
      expect(buildProblem({ VERCEL_ENV, VITE_AUTH_ENABLED: 'true' })).toMatch(/simulated sign-in/)
      expect(buildProblem({ VERCEL_ENV, VITE_AUTH_ENABLED: 'true', ...SUPABASE, VITE_SUPABASE_PUBLISHABLE_KEY: ' ' })).toMatch(/simulated sign-in/)
    }
  })

  it('refuses a key that is not the publishable one, even with sign-in off', () => {
    for (const key of ['sb_secret_oops', 'eyJhbGciOi']) {
      expect(buildProblem({ ...SUPABASE, VITE_SUPABASE_PUBLISHABLE_KEY: key })).toMatch(/sb_publishable_/)
    }
  })

  it('refuses a project URL the security headers would block', () => {
    for (const url of ['http://abc.supabase.co', 'https://abc.supabase.co/auth/v1/callback', 'https://example.com']) {
      expect(buildProblem({ VITE_AUTH_ENABLED: 'true', ...SUPABASE, VITE_SUPABASE_URL: url })).toMatch(/VITE_SUPABASE_URL/)
    }
  })
})
