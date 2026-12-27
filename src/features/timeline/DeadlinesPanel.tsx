import { format } from 'date-fns'
import { TZDate } from '@date-fns/tz'
import { nextDue } from '../../domain/daySheet'
import { phaseSegments } from '../../domain/phaseSegments'
import type { TimelineWindow } from '../../domain/timeline'
import type { Task } from '../../domain/types'
import { DeadlineNow } from './NowIndicator'
import { TaskButton } from './TaskButton'
import { MilestoneMark, PhaseSegment } from './TaskMarks'
import type { TaskHandlers } from './types'

type DeadlinesPanelProps = TaskHandlers & {
  tasks: Task[]
  /** Decides which due date is next. */
  now: Date
  window: TimelineWindow
}

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_5rem_5rem] items-center gap-x-4'

/** LP-3.16: tasks longer than a day, each as a bar over its whole length with its next and final due dates. */
export function DeadlinesPanel({ tasks, now, window, onOpenPhase, onRequestDelete }: DeadlinesPanelProps) {
  const due = (date: Date) => format(new TZDate(date, window.timeZone), 'MMM do')

  return (
    <section
      aria-labelledby="deadlines-title"
      data-task-region
      tabIndex={-1}
      className="border-3 border-border-strong bg-surface-task-box px-5 pt-3 pb-6 outline-none"
    >
      <div className={COLUMNS}>
        <h3
          id="deadlines-title"
          className="col-span-3 w-44 rounded-chip @2xl:col-span-1 @2xl:row-span-2 bg-task-box-title py-1 text-center font-banner text-label text-text-on-accent"
        >
          Deadlines
        </h3>
        <p className="col-span-2 col-start-2 text-center text-meta font-medium">Due Dates</p>
        <p className="col-start-2 text-center text-meta underline underline-offset-4">Next</p>
        <p className="text-center text-meta underline underline-offset-4">Final</p>
      </div>

      {tasks.length === 0 ? (
        <p className="pt-4 text-meta italic">No deadlines. Tasks longer than a day show up here.</p>
      ) : (
        <ul className="flex flex-col gap-6 pt-5">
          {tasks.map((task) => (
            <li key={task.id} className={COLUMNS}>
              <div className="relative flex flex-col">
                <div className="relative">
                  <TaskButton
                    task={task}
                    window={window}
                    onRequestDelete={onRequestDelete}
                    className="truncate px-3 text-center text-caption leading-5 font-medium"
                  />
                  {task.milestones?.map((m) => {
                    const start = Date.parse(task.start)
                    const at = (Date.parse(m.at) - start) / (Date.parse(task.end) - start)
                    return at >= 0 && at <= 1 ? (
                      <MilestoneMark key={m.id} task={task} milestone={m} at={at} axis="across" />
                    ) : null
                  })}
                </div>
                {task.phases && task.phases.length > 0 && (
                  <div className="relative h-3">
                    {phaseSegments(task, task.phases).map(({ id, startFr, endFr }) => (
                      <PhaseSegment
                        key={id}
                        task={task}
                        phase={task.phases!.find((p) => p.id === id)!}
                        startFr={startFr}
                        endFr={endFr}
                        axis="across"
                        window={window}
                        onOpenPhase={onOpenPhase}
                      />
                    ))}
                  </div>
                )}
                <DeadlineNow task={task} />
              </div>
              <p className="text-center text-meta whitespace-nowrap">
                <span className="sr-only">Next due </span>
                {due(nextDue(task, now))}
              </p>
              <p className="text-center text-meta whitespace-nowrap">
                <span className="sr-only">Final due </span>
                {due(new Date(task.end))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
