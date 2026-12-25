import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { useState } from 'react'
import { formatDayLabel } from '../../domain/timelineFormat'
import type { Task } from '../../domain/types'
import { usePGPageActions } from '../../store/pgPageStore'
import { TextLink } from '../../ui'
import { ConfirmDialog } from '../task-window/ConfirmDialog'
import { AllDayPopover } from './AllDayPopover'

type SheetHeaderProps = {
  day: Date
  /** "Today", "Tomorrow", "Dec 28th"… */
  dayName: string
  isToday: boolean
  timeZone: string
  /** That day's All Day and untimed tasks. */
  untimedTasks: Task[]
  /** How many tasks are on the sheet, for Unsort Day. */
  sheetCount: number
  /** Tells screen readers what an action did. */
  onAnnounce: (message: string) => void
}

type DayAction = 'unsort' | 'reset' | 'check'

/** The date, the day's name, and the view and day actions. Day actions apply to the day shown and ask first. */
export function SheetHeader({ day, dayName, isToday, timeZone, untimedTasks, sheetCount, onAnnounce }: SheetHeaderProps) {
  const { checkAll, resetDay, unsortDay } = usePGPageActions()
  const [pending, setPending] = useState<DayAction | null>(null)
  const zoned = new TZDate(day, timeZone)
  const dayLabel = formatDayLabel(day, timeZone)

  const actions: Record<DayAction, { proceed: string; description: string; run: () => void; done: string }> = {
    unsort: {
      proceed: 'Unsort Day',
      description: `${sheetCount === 1 ? 'The task' : `All ${sheetCount} tasks`} on the ${dayLabel} schedule will be taken off it. They stay in their folders.`,
      run: () => unsortDay(day),
      done: `${dayLabel} unsorted. Its tasks are back in their folders`,
    },
    reset: {
      proceed: 'Reset Checks',
      description: `Every checked task on ${dayLabel}${isToday ? ', and every day goal and theme,' : ''} will go back to to do.`,
      run: () => resetDay(day, isToday),
      done: `Checks reset for ${dayLabel}`,
    },
    check: {
      proceed: 'Check All',
      description: `Every task on ${dayLabel}${isToday ? ', and every day goal,' : ''} will be marked complete.`,
      run: () => checkAll(day, isToday),
      done: `Everything on ${dayLabel} marked complete`,
    },
  }
  const action = pending && actions[pending]

  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b-3 border-border-strong bg-surface-sheet-header px-6 py-4">
      <p aria-hidden="true" className="flex w-28 flex-col items-center text-center font-medium">
        <span className="text-caption">
          {format(zoned, 'MMM yyyy')},
          <br />
          {format(zoned, 'EEEE')}
        </span>
        <span className="text-title leading-none font-bold">{format(zoned, 'd')}</span>
      </p>

      <div className="flex flex-1 flex-col gap-1 whitespace-nowrap">
        <h2 id="timeline-date" className="text-section font-medium">
          {dayName}
          <span className="sr-only">, {dayLabel}</span>
        </h2>
        <div>
          <AllDayPopover tasks={untimedTasks} dayName={dayName} dayLabel={dayLabel} />
        </div>
      </div>

      {/* Column by column, as in the design: views and selection, then the actions that ask first. */}
      <div className="grid grid-flow-col grid-rows-3 justify-items-center gap-x-8 gap-y-1.5 whitespace-nowrap">
        {/* PLACEHOLDER: month and week views (LP-3.3) and multi-select (LP-6.12) are not built. */}
        <TextLink size="meta" placeholder>
          See Month
        </TextLink>
        <TextLink size="meta" placeholder>
          See Week
        </TextLink>
        <TextLink size="meta" placeholder>
          Select Task(s)
        </TextLink>
        <TextLink size="meta" disabled={sheetCount === 0} onClick={() => setPending('unsort')}>
          Unsort Day
        </TextLink>
        <TextLink size="meta" onClick={() => setPending('reset')}>
          Reset Checks
        </TextLink>
        <TextLink size="meta" onClick={() => setPending('check')}>
          Check All
        </TextLink>
      </div>

      <ConfirmDialog
        open={action !== null}
        title="Are you sure?"
        description={action?.description ?? ''}
        choices={[
          { label: 'Cancel', onSelect: () => setPending(null) },
          {
            label: action?.proceed ?? '',
            onSelect: () => {
              action?.run()
              if (action) onAnnounce(action.done)
              setPending(null)
            },
          },
        ]}
        onCancel={() => setPending(null)}
      />
    </header>
  )
}
