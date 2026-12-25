import { useState, type DragEvent, type ReactNode } from 'react'
import { changeHours, layoutColumn, MIN_BLOCK_HOURS, sheetTasks, visibleHours, type HourChange } from '../../domain/daySheet'
import type { SheetSlot } from '../../domain/schedule'
import type { TimelineWindow } from '../../domain/timeline'
import { formatHour } from '../../domain/timelineFormat'
import type { Category, Task } from '../../domain/types'
import { useDayHours, usePGPageActions } from '../../store/pgPageStore'
import { cx } from '../../ui'
import { endDrag, useDragStore } from './dragTask'
import { hoursToPx, SHEET, SHEET_COLUMNS } from './layout'
import { CurrentTimeText, NowIndicator } from './NowIndicator'
import { TaskBlock } from './TaskBlock'
import type { TaskHandlers } from './types'

type DaySheetProps = TaskHandlers & {
  day: Date
  /** Which way the sheet slides when this day appears; null for no slide (the first one). */
  slide: 'up' | 'down' | null
  /** Link text for the days either side, e.g. "Yesterday". */
  previousName: string
  nextName: string
  onStep: (days: 1 | -1) => void
  categories: Category[]
  /** Every scheduled task; the sheet picks the day's. */
  tasks: Task[]
  window: TimelineWindow
  onAnnounce: (message: string) => void
}

/**
 * LP-3.2: one day, top to bottom, with a column per category and an hour axis.
 * The arrows by the axis show or hide an hour at each end (LP-3.7); the strips
 * above and below move to the neighboring days (LP-3.8).
 */
export function DaySheet({
  day,
  slide,
  previousName,
  nextName,
  onStep,
  categories,
  tasks,
  window,
  onAnnounce,
  ...handlers
}: DaySheetProps) {
  const { timeZone } = window
  const { placeOnSheet } = usePGPageActions()
  const [preferred, setPreferred] = useDayHours()
  const hours = visibleHours(day, tasks, timeZone, preferred)
  const length = hours.endHour - hours.startHour
  const dayTasks = sheetTasks(tasks, day, timeZone)

  const drag = useDragStore((s) => s.drag)
  const [slot, setSlot] = useState<Omit<SheetSlot, 'day'> | null>(null)
  // The slot outlives an interrupted drag, so it only counts while one is on.
  const preview = drag ? slot : null

  /** The snapped start time under the pointer. */
  const hourAt = (event: DragEvent<HTMLElement>): number => {
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top
    const raw = hours.startHour + y / SHEET.rowHeight - (drag?.grabHours ?? 0)
    const snapped = Math.round(raw / SHEET.snapHours) * SHEET.snapHours
    return Math.min(hours.endHour - MIN_BLOCK_HOURS, Math.max(hours.startHour, snapped))
  }

  const hourButton = (change: HourChange, label: string, direction: 'up' | 'down') => {
    const next = changeHours(change, preferred, day, tasks, timeZone)
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        // Stays focusable at its limit, so repeated presses don't lose focus.
        aria-disabled={next === null || undefined}
        onClick={() => next && setPreferred(next)}
        className="interactive flex flex-1 items-center justify-center focus-visible:z-1 aria-disabled:opacity-25"
      >
        <Triangle direction={direction} className="w-5 fill-text" />
      </button>
    )
  }

  return (
    <div
      role="region"
      aria-label="Day schedule"
      data-task-region
      tabIndex={-1}
      className="relative outline-none"
    >
      <CurrentTimeText />
      {/* The column and axis colors run the full height, behind every row. */}
      <div aria-hidden="true" className={cx(SHEET_COLUMNS, 'absolute inset-0')}>
        {categories.map((c) => (
          <div key={c.id} data-board-theme={c.theme} className="bg-sheet-column" />
        ))}
        <div className="border-l-3 border-border-strong bg-surface-sheet-axis" />
      </div>

      <div className={cx(SHEET_COLUMNS, 'relative h-11')}>
        {categories.map((c) => (
          <div key={c.id} data-board-theme={c.theme} className="flex items-center justify-center">
            <h3 className="w-1/2 min-w-fit rounded-chip bg-sheet-pill px-2 py-0.5 text-center text-meta font-medium text-text-on-accent">
              {c.name}
            </h3>
          </div>
        ))}
        <HourControls className="border-b-3">
          {hourButton('extend-start', 'Show an earlier hour', 'up')}
          {hourButton('shrink-start', 'Hide the earliest hour', 'down')}
        </HourControls>
      </div>

      <DayStrip direction="up" name={previousName} onClick={() => onStep(-1)} />

      <div className={cx(SHEET_COLUMNS, 'relative')} style={{ height: hoursToPx(length) }}>
        <div className="col-span-3 overflow-hidden">
          <div
            key={day.toISOString()}
            className={cx(
              'grid h-full grid-cols-3',
              slide === 'down' && 'day-slide-down',
              slide === 'up' && 'day-slide-up',
            )}
          >
            {categories.map((c) => (
              <div
                key={c.id}
                role="group"
                aria-label={c.name}
                data-category-column={c.id}
                className="relative"
                onDragOver={(event) => {
                  if (!drag) return
                  event.preventDefault()
                  const hour = hourAt(event)
                  if (slot?.categoryId !== c.id || slot.hour !== hour) setSlot({ categoryId: c.id, hour })
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSlot(null)
                }}
                onDrop={(event) => {
                  if (!drag) return
                  event.preventDefault()
                  const hour = hourAt(event)
                  placeOnSheet(drag, { day, hour, categoryId: c.id })
                  onAnnounce(
                    drag.hours > 24
                      ? `${drag.title} starts at ${formatHour(hour)}. It is longer than a day, so it is under Deadlines`
                      : `${drag.title} scheduled in ${c.name} at ${formatHour(hour)}`,
                  )
                  setSlot(null)
                  // The dragged element may be gone, and then never reports the end itself.
                  endDrag()
                }}
              >
                {layoutColumn(
                  dayTasks.filter((t) => t.categoryId === c.id),
                  day,
                  hours,
                  timeZone,
                ).map((block) => (
                  <TaskBlock
                    key={block.task.id}
                    block={block}
                    day={day}
                    firstHour={hours.startHour}
                    window={window}
                    {...handlers}
                  />
                ))}
                {drag && preview?.categoryId === c.id && (
                  <div
                    aria-hidden="true"
                    data-testid="drop-preview"
                    className="pointer-events-none absolute inset-x-0.5 z-2 overflow-hidden rounded-chip border-2 border-dashed border-border-strong bg-sheet-strip px-1 text-center text-caption font-medium"
                    style={{
                      top: hoursToPx(preview.hour - hours.startHour),
                      height: hoursToPx(Math.min(Math.max(drag.hours, MIN_BLOCK_HOURS), hours.endHour - preview.hour)),
                    }}
                  >
                    {formatHour(preview.hour)} {drag.title}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <ol aria-label="Hours shown" className="text-center text-meta font-medium">
          {Array.from({ length }, (_, i) => (
            <li
              key={i}
              className="flex items-center justify-center border-t border-border-strong/40"
              style={{ height: SHEET.rowHeight }}
            >
              {formatHour(hours.startHour + i)}
            </li>
          ))}
        </ol>
        <NowIndicator day={day} hours={hours} timeZone={timeZone} />
      </div>

      <DayStrip direction="down" name={nextName} onClick={() => onStep(1)} />

      <div className={cx(SHEET_COLUMNS, 'relative h-9')}>
        <HourControls className="col-start-4 border-t-3">
          {hourButton('shrink-end', 'Hide the latest hour', 'up')}
          {hourButton('extend-end', 'Show a later hour', 'down')}
        </HourControls>
      </div>
    </div>
  )
}

/** The two hour arrows at one end of the axis: one shows an hour more, one an hour less. */
function HourControls({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={cx('flex divide-x divide-border-strong/40 border-l-3 border-border-strong bg-surface-sheet-control', className)}>
      {children}
    </div>
  )
}

/** "See Yesterday" / "See Tomorrow", across the three columns. */
function DayStrip({ direction, name, onClick }: { direction: 'up' | 'down'; name: string; onClick: () => void }) {
  const triangle = <Triangle direction={direction} className="w-5 fill-none stroke-text stroke-2" />
  return (
    <div className={cx(SHEET_COLUMNS, 'relative')}>
      <button
        type="button"
        onClick={onClick}
        className="interactive col-span-3 flex h-7 items-center justify-center gap-4 border-y border-border-strong bg-sheet-strip text-meta font-medium focus-visible:z-1"
      >
        {triangle}
        <span className="underline underline-offset-4">See {name}</span>
        {triangle}
      </button>
    </div>
  )
}

function Triangle({ direction, className }: { direction: 'up' | 'down'; className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 16" className={className}>
      <path d={direction === 'up' ? 'M12 2 22 14H2Z' : 'M12 14 2 2h20Z'} strokeLinejoin="round" />
    </svg>
  )
}
