import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { deadlineTasks, sheetTasks } from '../../domain/daySheet'
import { dayFrom, getTimelineWindow } from '../../domain/timeline'
import { relativeDayName } from '../../domain/timelineFormat'
import type { Task } from '../../domain/types'
import {
  useBoards,
  useCategories,
  usePageMeta,
  usePGPageActions,
  useScheduledTasks,
  useTasks,
  useTaskWindowActions,
} from '../../store/pgPageStore'
import { AddChip, FolderTabs } from '../../ui'
import { DaySheet } from './DaySheet'
import { DeadlinesPanel } from './DeadlinesPanel'
import { DeleteTaskDialog } from './DeleteTaskDialog'
import { useMoveNotice } from './moveNotice'
import { SheetHeader } from './SheetHeader'
import { SpecialTasks } from './SpecialTasks'
import type { TaskHandlers } from './types'
import { useUndoCheck } from './useUndoCheck'

/**
 * The time representation (LP-3): the day sheet under its header, Add Timed
 * Task, and the folder with the Special Tasks tab, which follows the day shown,
 * and the Goals & Values tab, filled by `goals`.
 */
export function TimelinePanel({ goals }: { goals?: ReactNode }) {
  const { timeZone } = usePageMeta()
  const allTasks = useTasks()
  const tasks = useScheduledTasks()
  const categories = useCategories()
  const columns = useBoards().flatMap((b) => categories[b.categoryId] ?? [])
  // Days are counted from when the page loads.
  // TODO: roll over at midnight once real data is wired in.
  const [anchor] = useState(() => new Date())
  const window = getTimelineWindow(anchor, timeZone)

  const [{ offset, slide }, setShown] = useState<{ offset: number; slide: 'up' | 'down' | null }>({ offset: 0, slide: null })
  const day = dayFrom(anchor, offset, timeZone)
  const [announcement, setAnnouncement] = useState('')

  const { deleteTask } = usePGPageActions()
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null)
  const deleteTrigger = useRef<HTMLElement | null>(null)
  const deleteRegion = useRef<HTMLElement | null>(null)

  const { openTaskWindow } = useTaskWindowActions()
  useEffect(
    () =>
      useMoveNotice.subscribe(({ notice }) => {
        if (notice) setAnnouncement(`${notice.title} moved to ${format(new TZDate(notice.start, timeZone), 'MMM do')}`)
      }),
    [timeZone],
  )

  const handlers: TaskHandlers = {
    // TW-1.4: clicking a phase opens the task in the window, slid to that subphase.
    onOpenPhase: (task, phase) =>
      openTaskWindow({ mode: 'edit', kind: 'task', taskId: task.id, phasePath: [phase.id] }),
    onRequestDelete: (task, trigger) => {
      deleteTrigger.current = trigger
      deleteRegion.current = trigger.closest<HTMLElement>('[data-task-region]')
      setPendingDelete(task)
    },
  }

  useUndoCheck((title) => setAnnouncement(`${title} is back to to do`))

  const nameOf = (o: number) => relativeDayName(o, dayFrom(anchor, o, timeZone), timeZone)

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="timeline-date" className="border-3 border-border-strong">
        <SheetHeader
          day={day}
          dayName={nameOf(offset)}
          isToday={offset === 0}
          timeZone={timeZone}
          sheetCount={sheetTasks(tasks, day, timeZone).length}
          onAnnounce={setAnnouncement}
        />
        <DaySheet
          day={day}
          slide={slide}
          previousName={nameOf(offset - 1)}
          nextName={nameOf(offset + 1)}
          onStep={(days) => {
            setShown({ offset: offset + days, slide: days === 1 ? 'up' : 'down' })
            setAnnouncement(`Showing ${nameOf(offset + days)}`)
          }}
          categories={columns}
          tasks={tasks}
          window={window}
          onAnnounce={setAnnouncement}
          {...handlers}
        />
      </section>

      <div className="flex items-center justify-end gap-4">
        <span aria-hidden="true" className="text-label">
          Add Timed Task
        </span>
        <AddChip
          label="Add Timed Task"
          size="compact"
          onClick={() => openTaskWindow({ mode: 'new', prefill: { kind: 'task', timing: 'timed' } })}
        />
      </div>

      {/* A little wider than the sheet on both sides, as in the design. */}
      <div className="-mx-[5.3%]">
        <FolderTabs
          label="Tasks and goals"
          tabs={[
            {
              id: 'special-tasks',
              label: 'Special Tasks',
              content: (
                <div className="flex flex-col gap-3.5">
                  <SpecialTasks tasks={allTasks} day={day} dayName={nameOf(offset)} window={window} onRequestDelete={handlers.onRequestDelete} />
                  <DeadlinesPanel tasks={deadlineTasks(tasks, window.start)} now={anchor} window={window} {...handlers} />
                </div>
              ),
            },
            { id: 'goals-and-values', label: 'Goals & Values', content: goals },
          ]}
        />
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>

      <DeleteTaskDialog
        task={pendingDelete}
        onProceed={() => {
          if (pendingDelete) deleteTask(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // After Proceed the task is gone, so focus falls back to where it was.
          const trigger = deleteTrigger.current
          if (trigger?.isConnected) trigger.focus()
          else deleteRegion.current?.focus()
        }}
      />
    </div>
  )
}
