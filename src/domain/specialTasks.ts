import { taskDates, taskKey } from './boardTasks'
import { toLocalDate } from './localTime'
import { getDayBounds, overlaps } from './timeline'
import type { Task } from './types'

/** What the Special Tasks tab lists for one day (LP-3.11a). */
export type SpecialTasks = {
  /** Scheduled for the whole day. */
  allDay: Task[]
  /** Scheduled for the day, with no time yet. */
  untimed: Task[]
  /** Off the schedule, whatever their date: one entry per task, however many occurrences are off it. */
  unscheduled: Task[]
}

export function specialTasks(tasks: readonly Task[], day: Date, timeZone: string): SpecialTasks {
  const bounds = getDayBounds(day, timeZone)
  const onDay = (timing: Task['timing']) =>
    tasks.filter((t) => !t.unscheduled && t.timing === timing && overlaps(t, bounds))
  const untimed = onDay('untimed')

  const date = toLocalDate(day.toISOString(), timeZone)
  const listed = new Set(untimed.map(taskKey))
  const off = new Map<string, Task>()
  for (const task of tasks) {
    const key = taskKey(task)
    if (!task.unscheduled || listed.has(key)) continue
    // A repeating task stands for the shown day's occurrence, else its first one.
    if (!off.has(key) || taskDates(task, timeZone)[0] === date) off.set(key, task)
  }
  return { allDay: onDay('all-day'), untimed, unscheduled: [...off.values()] }
}
