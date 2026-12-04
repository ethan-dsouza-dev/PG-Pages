import { describe, expect, it } from 'vitest'
import { MOCK_ADS } from '../data/mock/ads'
import { isSavedGalleryWall, restoreWall, rotationWeek, saveWall } from './galleryWall'

const seeded = () => {
  let n = 0
  return () => ((n = (n * 9301 + 49297) % 233280) / 233280)
}

describe('rotationWeek', () => {
  it('starts the week on Monday 00:00 local time', () => {
    expect(rotationWeek(new Date(2026, 11, 6, 23, 59))).toBe('2026-W49') // Sunday
    expect(rotationWeek(new Date(2026, 11, 7, 0, 0))).toBe('2026-W50') // Monday
  })

  it('uses the ISO week-year around New Year', () => {
    expect(rotationWeek(new Date(2026, 11, 31))).toBe('2026-W53')
    expect(rotationWeek(new Date(2027, 0, 4))).toBe('2027-W01')
  })
})

describe('restoreWall', () => {
  const [a, b, c, d] = MOCK_ADS

  it('brings the saved wall back in the same week, in slot order', () => {
    const wall = restoreWall(MOCK_ADS, { week: '2026-W49', adIds: [c.id, a.id, d.id] }, '2026-W49', 3)
    expect(wall.map((ad) => ad.id)).toEqual([c.id, a.id, d.id])
  })

  it('picks a fresh wall in a new week', () => {
    const wall = restoreWall(MOCK_ADS, { week: '2026-W48', adIds: [c.id, a.id, d.id] }, '2026-W49', 3, seeded())
    expect(wall).toHaveLength(3)
    expect(wall.map((ad) => ad.id)).toEqual(restoreWall(MOCK_ADS, undefined, '2026-W49', 3, seeded()).map((ad) => ad.id))
  })

  it('refills only the slots whose ad left the pool, without repeats', () => {
    const wall = restoreWall([a, b, c, d], { week: 'w', adIds: [a.id, 'gone', c.id] }, 'w', 3)
    expect(wall[0]).toBe(a)
    expect(wall[2]).toBe(c)
    expect([b, d]).toContain(wall[1])
  })

  it('fills a short saved wall up to the count', () => {
    const wall = restoreWall([a, b, c], { week: 'w', adIds: [b.id] }, 'w', 3)
    expect(wall[0]).toBe(b)
    expect(new Set(wall.map((ad) => ad.id)).size).toBe(3)
  })

  it('round-trips through saveWall', () => {
    const saved = saveWall([a, b, c], 'w')
    expect(isSavedGalleryWall(saved)).toBe(true)
    expect(restoreWall(MOCK_ADS, saved, 'w', 3)).toEqual([a, b, c])
  })
})
