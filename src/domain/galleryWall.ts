import { getISOWeek, getISOWeekYear } from 'date-fns'
import { pickAds } from './ads'
import type { Ad } from './types'

/*
 * LS-5.2 / LS-5.3: the gallery wall is saved with the rotation week it was
 * picked in. A new week brings a fresh wall (LP-8.5); within a week the saved
 * wall, swaps included (LP-8.2), comes back.
 */

/** The saved form of the wall: the week and the ad id in each slot. */
export type SavedGalleryWall = {
  /** ISO week, e.g. "2026-W49". */
  week: string
  adIds: string[]
}

/**
 * The rotation week `at` falls in: Monday 00:00 to Monday 00:00 in the
 * browser's time zone (LS-5.3), as an ISO week string.
 */
export function rotationWeek(at: Date): string {
  return `${getISOWeekYear(at)}-W${String(getISOWeek(at)).padStart(2, '0')}`
}

/** What gets saved for `wall` in `week`. */
export function saveWall(wall: readonly Ad[], week: string): SavedGalleryWall {
  return { week, adIds: wall.map((ad) => ad.id) }
}

/**
 * The wall to show this week. A saved wall from another week (or none) gives
 * a fresh pick; otherwise each saved ad comes back in its slot, and slots
 * whose ad left the pool are refilled with ads not already on the wall.
 */
export function restoreWall(
  pool: readonly Ad[],
  saved: SavedGalleryWall | undefined,
  week: string,
  count: number,
  random: () => number = Math.random,
): Ad[] {
  if (!saved || saved.week !== week) return pickAds(pool, count, random)

  const byId = new Map(pool.map((ad) => [ad.id, ad]))
  const kept = saved.adIds.slice(0, count).map((id) => byId.get(id))
  const hanging = new Set(kept.flatMap((ad) => (ad ? [ad.id] : [])))
  const missing = kept.filter((ad) => !ad).length + Math.max(0, count - kept.length)
  const spares = pickAds(
    pool.filter((ad) => !hanging.has(ad.id)),
    missing,
    random,
  )

  const wall = kept.map((ad) => ad ?? spares.shift()).filter((ad): ad is Ad => ad !== undefined)
  return [...wall, ...spares].slice(0, count)
}

/** True when `value` has the shape of a saved wall. */
export function isSavedGalleryWall(value: unknown): value is SavedGalleryWall {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v.week === 'string' && Array.isArray(v.adIds) && v.adIds.every((id) => typeof id === 'string')
}
