import { TZDate } from '@date-fns/tz'
import { addDays, startOfDay } from 'date-fns'
import type { HourRange, Task, TimeSpan } from './types'

/** Yesterday 00:00 → tomorrow 24:00 in the page's time zone. */
export type TimelineWindow = {
  start: Date
  end: Date
  /** Midnight of yesterday, today, and tomorrow. */
  days: [Date, Date, Date]
  timeZone: string
}

export function getTimelineWindow(now: Date, timeZone: string): TimelineWindow {
  const today = startOfDay(new TZDate(now, timeZone))
  const yesterday = toPlainDate(addDays(today, -1))
  return {
    start: yesterday,
    end: toPlainDate(addDays(today, 2)),
    days: [yesterday, toPlainDate(today), toPlainDate(addDays(today, 1))],
    timeZone,
  }
}

/** Midnight of the page-zone day `offset` days from the one containing `now`. */
export function dayFrom(now: Date, offset: number, timeZone: string): Date {
  return toPlainDate(addDays(startOfDay(new TZDate(now, timeZone)), offset))
}

/** TZDate is needed for zone-aware math, but callers get plain Dates. */
function toPlainDate(date: Date): Date {
  return new Date(date.getTime())
}

/** LP-3.5: a day shows 08:00–22:00 unless the user changes it or a task needs more. */
export const DEFAULT_HOURS: HourRange = { startHour: 8, endHour: 22 }
/** Midnight to midnight: as far as the hour arrows go (LP-3.7). */
export const FULL_DAY_HOURS: HourRange = { startHour: 0, endHour: 24 }

/** Timed tasks are drawn on the time sheet; All Day and untimed ones are not (LP-3.11a). */
export function isTimed(task: Task): boolean {
  return task.timing === undefined
}

/** `hour` o'clock (0–24, may be fractional) on the page-zone day containing `day`. 24 is the next midnight. */
export function hourOnDay(day: Date, hour: number, timeZone: string): Date {
  const midnight = startOfDay(new TZDate(day, timeZone))
  if (hour >= 24) return toPlainDate(addDays(midnight, 1))
  const time = new TZDate(midnight.getTime(), timeZone)
  time.setHours(Math.floor(hour), Math.round((hour % 1) * 60))
  return toPlainDate(time)
}

/** Wall-clock hours since local midnight, e.g. 7.5 for 07:30. */
function wallClockHours(time: Date, timeZone: string): number {
  const z = new TZDate(time, timeZone)
  return z.getHours() + z.getMinutes() / 60 + z.getSeconds() / 3600 + z.getMilliseconds() / 3_600_000
}

/**
 * Where `time` falls on the page-zone day containing `day`, in wall-clock hours:
 * 0 at or before its midnight, 24 at or after the next one. Wall-clock, so a
 * task at 10:00 sits on the 10am row on 23h and 25h DST days too.
 */
export function hoursIntoDay(time: Date, day: Date, timeZone: string): number {
  const bounds = getDayBounds(day, timeZone)
  if (time <= bounds.start) return 0
  if (time >= bounds.end) return 24
  return wallClockHours(time, timeZone)
}

/**
 * LP-3.6: the hours one day needs. Starts from `base` and grows, in whole hours,
 * to include every timed task start or end that falls on that day. Each start
 * or end keeps at least the hour next to it visible, so a task starting at 22:00
 * or ending at 08:00 still shows a sliver. Tasks that merely pass through the
 * day (started earlier, end later) don't extend it.
 */
export function getDayHours(
  day: Date,
  tasks: Task[],
  timeZone: string,
  base: HourRange = DEFAULT_HOURS,
): HourRange {
  const bounds = getDayBounds(day, timeZone)
  let { startHour, endHour } = base

  for (const task of tasks) {
    if (!isTimed(task)) continue
    const start = new Date(task.start)
    const end = new Date(task.end)
    if (end <= start) continue

    if (start >= bounds.start && start < bounds.end) {
      const h = Math.floor(wallClockHours(start, timeZone))
      startHour = Math.min(startHour, h)
      endHour = Math.max(endHour, h + 1)
    }
    if (end > bounds.start && end <= bounds.end) {
      // Ending exactly at the next midnight is 24:00 of this day.
      const h = end.getTime() === bounds.end.getTime() ? 24 : Math.ceil(wallClockHours(end, timeZone))
      endHour = Math.max(endHour, h)
      startHour = Math.min(startHour, h - 1)
    }
  }
  return { startHour, endHour }
}

/** That day's All Day and untimed tasks, in fixture order (LP-3.11a). */
export function getUntimedTasksForDay(tasks: Task[], day: Date, timeZone: string): Task[] {
  const bounds = getDayBounds(day, timeZone)
  return tasks.filter((task) => !isTimed(task) && overlaps(task, bounds))
}

/** Midnight-to-midnight bounds of the day containing `day`, in `timeZone`. */
export function getDayBounds(day: Date, timeZone: string): { start: Date; end: Date } {
  const start = startOfDay(new TZDate(day, timeZone))
  return { start: toPlainDate(start), end: toPlainDate(addDays(start, 1)) }
}

export function overlaps(span: TimeSpan, bounds: { start: Date; end: Date }): boolean {
  return new Date(span.start) < bounds.end && new Date(span.end) > bounds.start
}
