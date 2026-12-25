import type { HourRange, PGPage } from './types'

/*
 * LS-3.6: a saved page is checked before it is used. The check is structural
 * (the fields the app reads on load), not a full schema: it catches rows that
 * are corrupt or from an unknown format, so one bad row can be skipped while
 * the rest of the user's pages still load.
 */

const isString = (v: unknown): v is string => typeof v === 'string'
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const hasId = (v: unknown) => isObject(v) && isString(v.id)

/** True when `value` looks like a PG Page the app can show. */
export function isPGPage(value: unknown): value is PGPage {
  if (!isObject(value)) return false
  return (
    isString(value.id) &&
    isString(value.name) &&
    isString(value.ownerName) &&
    typeof value.version === 'number' &&
    isString(value.timeZone) &&
    isString(value.resetTime) &&
    isString(value.lastResetAt) &&
    Array.isArray(value.goals) &&
    value.goals.every(hasId) &&
    Array.isArray(value.tasks) &&
    value.tasks.every((t) => hasId(t) && isString((t as Record<string, unknown>).start) && isString((t as Record<string, unknown>).end)) &&
    Array.isArray(value.boards) &&
    value.boards.every(hasId)
  )
}

/** True for whole hours with 0 ≤ startHour < endHour ≤ 24. */
export function isHourRange(value: unknown): value is HourRange {
  if (!isObject(value)) return false
  const { startHour, endHour } = value
  return Number.isInteger(startHour) && Number.isInteger(endHour) && 0 <= (startHour as number) && (startHour as number) < (endHour as number) && (endHour as number) <= 24
}
