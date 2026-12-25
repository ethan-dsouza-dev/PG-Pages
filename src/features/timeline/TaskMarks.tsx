import type { TimelineWindow } from '../../domain/timeline'
import { describeSpan } from '../../domain/timelineFormat'
import type { Milestone, Phase, Task } from '../../domain/types'
import { useTaskWindowActions } from '../../store/pgPageStore'
import { cx } from '../../ui'
import type { OpenPhaseHandler } from './types'

/** Which way time runs: down the day sheet, or along a deadline's bar. */
type Axis = 'down' | 'across'

const pct = (fraction: number) => `${+(fraction * 100).toFixed(3)}%`

type PhaseSegmentProps = {
  task: Task
  phase: Phase
  /** Where the phase sits along its strip, 0–1. */
  startFr: number
  endFr: number
  axis: Axis
  window: TimelineWindow
  onOpenPhase: OpenPhaseHandler
}

/**
 * LP-3.14: one section of a task's phase strip; opens that subphase.
 * TODO(OQ-1): the green, red, and white ticks and the teal section drawn on the
 * design's strips are undecided (specs/briefs/00-README.md).
 */
export function PhaseSegment({ task, phase, startFr, endFr, axis, window, onOpenPhase }: PhaseSegmentProps) {
  const size = pct(endFr - startFr)
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      title={phase.title}
      aria-label={`${phase.title} phase of ${task.title}, ${describeSpan(phase, window)}`}
      onClick={() => onOpenPhase(task, phase)}
      className={cx(
        'interactive absolute border-phase-gap bg-phase hover:brightness-150 focus-visible:z-1',
        axis === 'down' ? 'inset-x-0 not-first:border-t' : 'inset-y-0 not-first:border-l',
      )}
      style={axis === 'down' ? { top: pct(startFr), height: size } : { left: pct(startFr), width: size }}
    />
  )
}

/** LP-3.13: a milestone, a clickable line across its task that opens the task. */
export function MilestoneMark({ task, milestone, at, axis }: { task: Task; milestone: Milestone; at: number; axis: Axis }) {
  const { openTaskWindow } = useTaskWindowActions()
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      title={milestone.label}
      aria-label={`Milestone ${milestone.label} on ${task.title}`}
      onClick={() => openTaskWindow({ mode: 'edit', kind: 'task', taskId: task.id })}
      // A wider transparent hit area keeps the 2px line easy to click.
      className={cx(
        'interactive absolute flex items-center justify-center',
        axis === 'down' ? 'inset-x-0 h-2.5 -translate-y-1/2' : 'inset-y-0 w-2.5 -translate-x-1/2',
      )}
      style={axis === 'down' ? { top: pct(at) } : { left: pct(at) }}
    >
      <span className={cx('bg-milestone', axis === 'down' ? 'h-0.5 w-full' : 'h-full w-0.5')} />
    </button>
  )
}
