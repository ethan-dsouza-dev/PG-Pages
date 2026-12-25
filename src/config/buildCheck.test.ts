import { describe, expect, it } from 'vitest'
import { buildProblem } from './buildCheck'

describe('buildProblem', () => {
  it('allows local and preview builds with sign-in off', () => {
    expect(buildProblem({})).toBeNull()
    expect(buildProblem({ VERCEL_ENV: 'preview' })).toBeNull()
    expect(buildProblem({ VERCEL_ENV: 'preview', VITE_AUTH_ENABLED: 'false' })).toBeNull()
  })

  it('refuses a live build without sign-in', () => {
    for (const VITE_AUTH_ENABLED of [undefined, '', 'false', 'maybe']) {
      expect(buildProblem({ VERCEL_ENV: 'production', VITE_AUTH_ENABLED })).toMatch(/requires sign-in/)
    }
  })

  it('refuses any build that would ship the test sign-in', () => {
    for (const VERCEL_ENV of [undefined, 'preview', 'production']) {
      expect(buildProblem({ VERCEL_ENV, VITE_AUTH_ENABLED: 'true' })).toMatch(/test sign-in/)
    }
  })
})
