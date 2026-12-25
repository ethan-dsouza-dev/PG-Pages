import { useRef, type ComponentProps } from 'react'
import { describeSpan } from '../../domain/timelineFormat'
import type { TimelineWindow } from '../../domain/timeline'
import type { Task } from '../../domain/types'
import { usePGPageActions } from '../../store/pgPageStore'
import { cx } from '../../ui'
import { focusTaskRegion, taskKeys } from './contextMenuKeys'
import { TaskContextMenu } from './TaskContextMenu'
import type { RequestDeleteHandler } from './types'

type TaskButtonProps = Omit<ComponentProps<'div'>, 'onClick' | 'onKeyDown' | 'role'> & {
  task: Task
  /** Names the days in the task's spoken time range. */
  window: TimelineWindow
  onRequestDelete: RequestDeleteHandler
}

/**
 * The clickable part of a task on the sheet or under Deadlines: a click (or
 * Enter/Space) toggles it, a right-click (or Shift+F10) opens its menu. A div
 * rather than a <button>, which Firefox won't drag.
 */
export function TaskButton({ task, window, onRequestDelete, className, ...props }: TaskButtonProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { toggleTask, unscheduleTask } = usePGPageActions()
  const time = describeSpan(task, window)
  const status = task.inactive ? 'inactive' : task.completed ? 'done' : 'to do'
  const toggle = () => {
    // Inactive tasks are not checkable (OQ-16).
    if (!task.inactive) toggleTask(task.id)
  }

  return (
    <TaskContextMenu
      task={task}
      onRemove={() => {
        // The task leaves the schedule, so park focus on its region first.
        focusTaskRegion(ref.current)
        unscheduleTask(task.id)
      }}
      onRequestDelete={() => ref.current && onRequestDelete(task, ref.current)}
    >
      <div
        {...props}
        ref={ref}
        role="button"
        tabIndex={0}
        title={`${task.title}, ${time}`}
        aria-pressed={task.inactive ? undefined : task.completed}
        aria-disabled={task.inactive || undefined}
        aria-keyshortcuts="Shift+F10"
        aria-label={`${task.title}, ${time}, ${status}`}
        onClick={toggle}
        onKeyDown={taskKeys(toggle)}
        className={cx(
          'interactive text-text-on-accent select-none',
          task.inactive
            ? 'bg-board-item-inactive'
            : task.completed
              ? 'bg-task-done inset-ring-2 inset-ring-task-done-outline'
              : 'bg-task-todo',
          className,
        )}
      >
        {task.title}
      </div>
    </TaskContextMenu>
  )
}
