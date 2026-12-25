import { getDayBounds, getDayHours, hoursIntoDay, isTimed, overlaps } from './timeline'
import type { HourRange, Task } from './types'

/*
 * The vertical day sheet (LP-3.2): which tasks it draws, how they share a
 * category column, and how the hour arrows change its range. Positions are in
 * wall-clock hours; components only multiply by the row height.
 */

const HOUR_MS = 3_600_000

/**
 * A timed task longer than a day. It is listed under Deadlines instead of
 * covering the whole sheet; a task that just runs past midnight stays on it.
 */
export function isDeadline(task: Task): boolean {
  return isTimed(task) && Date.parse(task.end) - Date.parse(task.start) > 24 * HOUR_MS
}

/** The tasks drawn on `day`'s sheet. */
export function sheetTasks(tasks: readonly Task[], day: Date, timeZone: string): Task[] {
  const bounds = getDayBounds(day, timeZone)
  return tasks.filter((t) => isTimed(t) && !isDeadline(t) && overlaps(t, bounds))
}

/** The hours `day` shows: what the user set, plus any its tasks need (LP-3.6). */
export function visibleHours(day: Date, tasks: readonly Task[], timeZone: string, preferred: HourRange): HourRange {
  return getDayHours(day, sheetTasks(tasks, day, timeZone), timeZone, preferred)
}

export type HourChange = 'extend-start' | 'shrink-start' | 'extend-end' | 'shrink-end'

/**
 * LP-3.7: the preferred range after one press of an hour arrow, or null when
 * the press could not change what is shown (already at midnight, a task needs
 * that hour, or only one hour is left).
 */
export function changeHours(
  change: HourChange,
  preferred: HourRange,
  day: Date,
  tasks: readonly Task[],
  timeZone: string,
): HourRange | null {
  const shown = visibleHours(day, tasks, timeZone, preferred)
  const next: HourRange = { ...preferred }
  if (change === 'extend-start') next.startHour = shown.startHour - 1
  else if (change === 'shrink-start') next.startHour = shown.startHour + 1
  else if (change === 'extend-end') next.endHour = shown.endHour + 1
  else next.endHour = shown.endHour - 1

  if (next.startHour < 0 || next.endHour > 24 || next.startHour >= next.endHour) return null
  const after = visibleHours(day, tasks, timeZone, next)
  return after.startHour === shown.startHour && after.endHour === shown.endHour ? null : next
}

/** One task's place in its column. Hours are clipped to the visible range. */
export type SheetBlock = {
  task: Task
  startHour: number
  endHour: number
  /** 0-based position among the side-by-side lanes. */
  lane: number
  laneCount: number
  /** The task runs past the top / bottom of the sheet. */
  startsBefore: boolean
  endsAfter: boolean
}

/** Every column has room for two tasks side by side, as designed; more lanes appear only when needed. */
const MIN_LANES = 2
/** Shorter tasks still take this much room, so their neighbors must not overlap it. */
export const MIN_BLOCK_HOURS = 0.5

/**
 * Lays out one category's tasks. A task goes in the first lane that is free;
 * when both are taken, that group of overlapping tasks gets another lane.
 */
export function layoutColumn(tasks: readonly Task[], day: Date, hours: HourRange, timeZone: string): SheetBlock[] {
  const bounds = getDayBounds(day, timeZone)
  const placed = tasks
    .map((task) => {
      const start = new Date(task.start)
      const end = new Date(task.end)
      const from = Math.max(hoursIntoDay(start, day, timeZone), hours.startHour)
      const to = Math.min(hoursIntoDay(end, day, timeZone), hours.endHour)
      return {
        task,
        startHour: Math.min(from, hours.endHour - MIN_BLOCK_HOURS),
        endHour: to,
        lane: 0,
        laneCount: MIN_LANES,
        startsBefore: start < bounds.start,
        endsAfter: end > bounds.end,
      }
    })
    .map((b) => ({ ...b, endHour: Math.max(b.endHour, b.startHour + MIN_BLOCK_HOURS) }))
    .sort((a, b) => a.startHour - b.startHour || b.endHour - a.endHour)

  let group: SheetBlock[] = []
  let laneEnds: number[] = []
  const closeGroup = () => {
    const laneCount = Math.max(MIN_LANES, laneEnds.length)
    for (const block of group) block.laneCount = laneCount
    group = []
    laneEnds = []
  }
  for (const block of placed) {
    if (laneEnds.every((end) => end <= block.startHour)) closeGroup()
    const free = laneEnds.findIndex((end) => end <= block.startHour)
    block.lane = free === -1 ? laneEnds.length : free
    laneEnds[block.lane] = block.endHour
    group.push(block)
  }
  closeGroup()
  return placed
}

/* ---------- Deadlines ---------- */

/** Deadlines still running at `from` or yet to start, the soonest final date first. */
export function deadlineTasks(tasks: readonly Task[], from: Date): Task[] {
  return tasks
    .filter((t) => isDeadline(t) && new Date(t.end) > from)
    .sort((a, b) => Date.parse(a.end) - Date.parse(b.end))
}

/** The next date something is due: the end of a phase or a milestone still ahead, else the task's own end. */
export function nextDue(task: Task, now: Date): Date {
  const ahead = [...(task.phases ?? []).map((p) => p.end), ...(task.milestones ?? []).map((m) => m.at)]
    .map((iso) => Date.parse(iso))
    .filter((t) => t > now.getTime())
  return new Date(Math.min(Date.parse(task.end), ...ahead))
}

/** How far through `task` the moment `now` is (0–1), or null when it is outside it. */
export function progressAt(task: Task, now: Date): number | null {
  const start = Date.parse(task.start)
  const fraction = (now.getTime() - start) / (Date.parse(task.end) - start)
  return fraction >= 0 && fraction <= 1 ? fraction : null
}
