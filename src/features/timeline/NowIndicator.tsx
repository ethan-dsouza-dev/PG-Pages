import { format } from 'date-fns'
import { progressAt } from '../../domain/daySheet'
import { getDayBounds, hoursIntoDay } from '../../domain/timeline'
import type { HourRange, Task } from '../../domain/types'
import { hoursToPx } from './layout'
import { useNow } from './useNow'

type NowIndicatorProps = {
  day: Date
  hours: HourRange
  timeZone: string
}

/**
 * LP-3.9: the red "now" line, overhanging the sheet on both sides. Owns its own
 * clock so the minute tick re-renders only this. Hidden (not clamped) on other
 * days and outside the visible hours, where it would point at the wrong time.
 */
export function NowIndicator({ day, hours, timeZone }: NowIndicatorProps) {
  const now = useNow()
  const { start, end } = getDayBounds(day, timeZone)
  const hour = hoursIntoDay(now, day, timeZone)
  if (now < start || now >= end || hour < hours.startHour || hour >= hours.endHour) return null

  return (
    <div
      aria-hidden="true"
      data-testid="now-indicator"
      className="pointer-events-none absolute -inset-x-5 z-3 h-0.5 -translate-y-1/2 bg-now"
      style={{ top: hoursToPx(hour - hours.startHour) }}
    />
  )
}

/** The same line across a deadline's bar, as far along as the task's time has run. */
export function DeadlineNow({ task }: { task: Task }) {
  const progress = progressAt(task, useNow())
  if (progress === null) return null
  return (
    <div
      aria-hidden="true"
      data-testid="deadline-now"
      className="pointer-events-none absolute -inset-y-2.5 z-1 w-0.5 -translate-x-1/2 bg-now"
      style={{ left: `${progress * 100}%` }}
    />
  )
}

/** Screen-reader text for the current time. Not a live region: a minutely announcement is noise. */
export function CurrentTimeText() {
  const now = useNow()
  return <span className="sr-only">Current time {format(now, 'h:mm a')}</span>
}
