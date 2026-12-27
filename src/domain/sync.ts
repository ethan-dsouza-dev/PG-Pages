/*
 * Which copy of a page wins when two devices changed it
 * (specs/backend-functionality.md BE-4.5, BE-4.6).
 */

/** Shape of the synced `PGPage`. Raise it, with a migration, when old apps could no longer read a page (BE-3.5). */
export const PAGE_FORMAT = 1

/** Compares instants, not text: the server writes times differently ("+00:00" and microseconds). */
const time = (iso: string | undefined) => (iso ? Date.parse(iso) || 0 : 0)

export const sameInstant = (a: string | undefined, b: string | undefined) => time(a) === time(b)

/**
 * True when the local copy was edited later than the other one. A tie goes to
 * the other copy: a page only changed by the daily reset keeps its last edit
 * time, so the reset alone never beats, or ties ahead of, a real edit.
 */
export function localWins(localEditedAt: string | undefined, otherEditedAt: string | undefined): boolean {
  return time(localEditedAt) > time(otherEditedAt)
}
