import { useId, type ReactNode } from 'react'
import { taskKey } from '../../domain/boardTasks'
import { specialTasks } from '../../domain/specialTasks'
import type { TimelineWindow } from '../../domain/timeline'
import type { Task } from '../../domain/types'
import { dragTaskProps } from './dragTask'
import { TaskButton } from './TaskButton'
import { TomorrowBin } from './TomorrowBin'
import type { RequestDeleteHandler } from './types'

type SpecialTasksProps = {
  /** Every task on the page, scheduled or not. */
  tasks: Task[]
  day: Date
  /** "Today", "Tomorrow", "Dec 28th"… */
  dayName: string
  window: TimelineWindow
  onRequestDelete: RequestDeleteHandler
}

/** LP-3.11a, LP-3.17: the shown day's untimed and all-day tasks, everything off the schedule, and the Tomorrow Bin. */
export function SpecialTasks({ tasks, day, dayName, window, onRequestDelete }: SpecialTasksProps) {
  const { allDay, untimed, unscheduled } = specialTasks(tasks, day, window.timeZone)
  const chips = (list: Task[], when: string) =>
    list.map((task) => (
      <li key={task.id}>
        <TaskButton
          task={task}
          when={when}
          window={window}
          onRequestDelete={onRequestDelete}
          {...dragTaskProps(task, { key: taskKey(task), taskId: task.id }, false)}
          className="truncate rounded-chip px-3 py-1.5 text-center text-meta"
        />
      </li>
    ))

  return (
    <div className="grid gap-3.5 @2xl:grid-cols-[588fr_621fr_250fr]">
      <TaskBox title="Untimed Tasks" note="(Unsorted)">
        <ChipGroup title={dayName} empty="Nothing without a time.">
          {chips(untimed, 'no set time')}
        </ChipGroup>
        <ChipGroup title="Not on the schedule" empty="Everything is on the schedule.">
          {chips(unscheduled, 'not on the schedule')}
        </ChipGroup>
      </TaskBox>
      <TaskBox title="All-Day Task" note="(Reminders)">
        <ChipGroup title={dayName} empty="No all-day tasks.">
          {chips(allDay, 'all day')}
        </ChipGroup>
      </TaskBox>
      <TomorrowBin />
    </div>
  )
}

/** A bordered box whose contents scroll under its title. */
function TaskBox({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      data-task-region
      tabIndex={-1}
      className="flex max-h-80 min-w-0 flex-col gap-2 border-3 border-border-strong bg-surface-task-box pt-5 outline-none @2xl:h-72"
    >
      <h3
        id={titleId}
        className="mx-4 w-fit min-w-3/5 rounded-chip bg-task-box-title px-4 py-1.5 text-center font-banner text-label leading-tight text-text-on-accent"
      >
        {title} <span className="block">{note}</span>
      </h3>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1.5 pb-4">{children}</div>
    </section>
  )
}

function ChipGroup({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  const titleId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <h4 id={titleId} className="text-caption font-medium">
        {title}
      </h4>
      {children.length === 0 ? (
        <p className="text-caption italic">{empty}</p>
      ) : (
        <ul aria-labelledby={titleId} className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
          {children}
        </ul>
      )}
    </div>
  )
}
