import { taskKey } from '../../domain/boardTasks'
import type { SheetBlock } from '../../domain/daySheet'
import { hoursIntoDay, type TimelineWindow } from '../../domain/timeline'
import { cx } from '../../ui'
import { dragTaskProps } from './dragTask'
import { hoursToPx } from './layout'
import { TaskButton } from './TaskButton'
import { MilestoneMark, PhaseSegment } from './TaskMarks'
import type { TaskHandlers } from './types'

type TaskBlockProps = TaskHandlers & {
  block: SheetBlock
  day: Date
  /** First hour the sheet shows. */
  firstHour: number
  window: TimelineWindow
}

/** One task on the day sheet, with its phase strip down the right side. */
export function TaskBlock({ block, day, firstHour, window, onOpenPhase, onRequestDelete }: TaskBlockProps) {
  const { task, startHour, endHour, lane, laneCount, startsBefore, endsAfter } = block
  const length = endHour - startHour
  /** Where an instant falls along the block, 0–1. */
  const along = (iso: string) => {
    const hour = hoursIntoDay(new Date(iso), day, window.timeZone)
    return Math.min(1, Math.max(0, (hour - startHour) / length))
  }
  const phases = (task.phases ?? [])
    .map((phase) => ({ phase, startFr: along(phase.start), endFr: along(phase.end) }))
    .filter((p) => p.endFr > p.startFr)
  const milestones = (task.milestones ?? [])
    .map((milestone) => ({ milestone, at: along(milestone.at) }))
    .filter(({ milestone, at }) => (at > 0 || milestone.at === task.start) && (at < 1 || milestone.at === task.end))

  return (
    <div
      className="absolute p-0.5"
      style={{
        top: hoursToPx(startHour - firstHour),
        height: hoursToPx(length),
        left: `${(lane / laneCount) * 100}%`,
        width: `${100 / laneCount}%`,
      }}
    >
      <div
        className={cx(
          'relative flex h-full overflow-hidden rounded-chip has-focus-visible:overflow-visible',
          startsBefore && 'rounded-t-none',
          endsAfter && 'rounded-b-none',
        )}
      >
        <TaskButton
          task={task}
          window={window}
          onRequestDelete={onRequestDelete}
          {...dragTaskProps(task, { key: taskKey(task), taskId: task.id })}
          className={cx(
            'min-w-0 flex-1 overflow-hidden rounded-[inherit] px-1 text-center text-caption font-medium break-words',
            phases.length > 0 && 'rounded-r-none',
            length < 1 ? 'leading-none' : 'pt-1.5',
          )}
        />
        {phases.length > 0 && (
          <div className="relative w-3.5 shrink-0">
            {phases.map((p) => (
              <PhaseSegment key={p.phase.id} task={task} axis="down" window={window} onOpenPhase={onOpenPhase} {...p} />
            ))}
          </div>
        )}
        {milestones.map(({ milestone, at }) => (
          <MilestoneMark key={milestone.id} task={task} milestone={milestone} at={at} axis="down" />
        ))}
      </div>
    </div>
  )
}
