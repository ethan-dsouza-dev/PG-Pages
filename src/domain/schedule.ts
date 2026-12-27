import { TZDate } from '@date-fns/tz'
import { addDays } from 'date-fns'
import { defaultFolderId, findFolder, folderOfKey, placeKey, representativeTask, taskDates, taskKey, tasksForKey } from './boardTasks'
import { sheetTasks } from './daySheet'
import { toLocalDate } from './localTime'
import { compact, createInstance, moveTo, type SaveContext } from './taskSave'
import { dayFrom, hourOnDay, isTimed } from './timeline'
import type { CategoryId, PGPage, Task } from './types'

/*
 * Dragging between the folders and the day sheet (LP-6.13), the Tomorrow Bin
 * (LP-3.17), and Unsort Day (LP-5.4), as pure page reducers.
 */

const HOUR_MS = 3_600_000

/** What is being dragged: a board chip (a key), or one block on the sheet (`taskId`). */
export type DragSource = { key: string; taskId?: string }

export type SheetSlot = {
  /** Any instant on the day dropped on. */
  day: Date
  /** Wall-clock start, e.g. 9.25 for 9:15. */
  hour: number
  categoryId: CategoryId
}

/** How long a dropped task lasts: its own length, or an hour if it has no time yet. */
export function dropDurationMs(task: Task): number {
  return isTimed(task) ? Math.max(Date.parse(task.end) - Date.parse(task.start), 0) || HOUR_MS : HOUR_MS
}

/**
 * The occurrence a dropped chip schedules: the one already on that day, else one
 * waiting off the schedule, else a one-off task's upcoming date. Undefined means
 * every occurrence belongs to another day, so a new one is needed.
 */
function occurrenceToPlace(series: readonly Task[], date: string, now: Date, timeZone: string): Task | undefined {
  const onDay = series.find((t) => !t.unscheduled && taskDates(t, timeZone).includes(date))
  if (onDay) return onDay
  const waiting = series.find((t) => t.unscheduled)
  if (waiting) return waiting
  return series.length === 1 && Date.parse(series[0].end) > now.getTime() ? series[0] : undefined
}

/** Files every occurrence under `key` in `folderId`, changing category when the folder's differs. */
function refile(page: PGPage, key: string, folderId: string): PGPage {
  const folder = findFolder(page.boards, folderId)
  if (!folder || folderOfKey(page.boards, key)?.id === folderId) return page
  return {
    ...page,
    boards: placeKey(page.boards, key, folderId),
    tasks: page.tasks.map((t) =>
      taskKey(t) === key && t.categoryId !== folder.categoryId ? { ...t, categoryId: folder.categoryId } : t,
    ),
  }
}

/**
 * Drops a task on the day sheet: it starts at the slot's time and keeps its
 * length. Dropping it in another category's column files it in that category's
 * default folder.
 */
export function placeOnSheet(page: PGPage, source: DragSource, slot: SheetSlot, context: SaveContext): PGPage {
  const tz = page.timeZone
  const series = tasksForKey(page.tasks, source.key)
  const date = toLocalDate(slot.day.toISOString(), tz)
  const target = source.taskId
    ? series.find((t) => t.id === source.taskId)
    : occurrenceToPlace(series, date, context.now, tz)
  const model = target ?? representativeTask(series, date, tz)
  if (!model) return page

  const start = hourOnDay(slot.day, slot.hour, tz)
  const startIso = start.toISOString()
  const endIso = new Date(start.getTime() + dropDurationMs(model)).toISOString()

  let next: PGPage
  if (target) {
    const moved = compact({ ...target, ...moveTo(target, startIso, endIso), timing: undefined, unscheduled: undefined })
    next = { ...page, tasks: page.tasks.map((t) => (t === target ? moved : t)) }
  } else {
    const known = new Set(page.tasks.map((t) => t.id))
    next = createInstance(page, model.id, startIso, endIso, context)
    // A copy of an All Day or untimed occurrence becomes timed.
    next = { ...next, tasks: next.tasks.map((t) => (known.has(t.id) ? t : compact({ ...t, timing: undefined }))) }
  }

  if (model.categoryId === slot.categoryId) return next
  const folderId = defaultFolderId(page.boards, slot.categoryId)
  return folderId ? refile(next, source.key, folderId) : next
}

/** Drops a block from the sheet on a folder: that occurrence leaves the schedule, and the task is filed there. */
export function returnToFolder(page: PGPage, taskId: string, folderId: string): PGPage {
  const task = page.tasks.find((t) => t.id === taskId)
  if (!task || !findFolder(page.boards, folderId)) return page
  const off = { ...page, tasks: page.tasks.map((t) => (t === task ? { ...t, unscheduled: true } : t)) }
  return refile(off, taskKey(task), folderId)
}

/**
 * LP-3.17: moves one occurrence to the day after its own, at the same wall-clock
 * time and length. One that is off the schedule has no day to count from, so it
 * goes on tomorrow without a time. A board chip means its representative.
 */
export function moveToNextDay(page: PGPage, source: DragSource, now: Date): PGPage {
  const tz = page.timeZone
  const series = tasksForKey(page.tasks, source.key)
  const task = source.taskId
    ? series.find((t) => t.id === source.taskId)
    : representativeTask(series, toLocalDate(now.toISOString(), tz), tz)
  if (!task) return page

  const dayAfter = (iso: string) => addDays(new TZDate(iso, tz), 1).getTime()
  let start: number
  let end: number
  if (task.unscheduled) {
    start = dayFrom(now, 1, tz).getTime()
    end = dayFrom(now, 2, tz).getTime()
  } else {
    start = dayAfter(task.start)
    // Whole days run midnight to midnight, however long a clock change makes them.
    end = isTimed(task) ? start + Date.parse(task.end) - Date.parse(task.start) : dayAfter(task.end)
  }
  const moved = compact({
    ...task,
    ...moveTo(task, new Date(start).toISOString(), new Date(end).toISOString()),
    timing: task.unscheduled ? 'untimed' : task.timing,
    unscheduled: undefined,
  })
  return { ...page, tasks: page.tasks.map((t) => (t === task ? moved : t)) }
}

/** LP-5.4 Unsort Day: takes everything on `day`'s sheet off the schedule. The tasks stay in their folders. */
export function unsortDay(page: PGPage, day: Date): PGPage {
  const ids = new Set(sheetTasks(page.tasks.filter((t) => !t.unscheduled), day, page.timeZone).map((t) => t.id))
  if (ids.size === 0) return page
  return { ...page, tasks: page.tasks.map((t) => (ids.has(t.id) ? { ...t, unscheduled: true } : t)) }
}
