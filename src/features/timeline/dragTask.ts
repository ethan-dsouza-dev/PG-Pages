import type { DragEvent } from 'react'
import { create } from 'zustand'
import { dropDurationMs, type DragSource } from '../../domain/schedule'
import type { Task } from '../../domain/types'
import { usePGPageActions } from '../../store/pgPageStore'
import { SHEET } from './layout'

/*
 * LP-6.13: dragging tasks between the folders and the day sheet, with native
 * drag and drop so the page scrolls by itself while dragging from a folder far
 * below. Browsers hide the dragged data until the drop, so it is kept here.
 */

type TaskDrag = DragSource & {
  title: string
  /** How many hours the task will take on the sheet. */
  hours: number
  /** How far below the block's top it was grabbed, in hours. */
  grabHours: number
}

type DragState = {
  drag: TaskDrag | null
  /** The folder a sheet block is held over. */
  overFolder: string | null
}

export const useDragStore = create<DragState>()(() => ({ drag: null, overFolder: null }))

export function endDrag(): void {
  useDragStore.setState({ drag: null, overFolder: null })
}

/**
 * Props that make an element drag `task`. A board chip passes only its `key`;
 * anything standing for one occurrence also its `taskId`. `toScale` says the
 * element is drawn on the sheet's hour scale, so where it was grabbed counts.
 */
export function dragTaskProps(task: Task, source: DragSource, toScale = source.taskId !== undefined) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', task.title)
      const top = event.currentTarget.getBoundingClientRect().top
      useDragStore.setState({
        drag: {
          ...source,
          title: task.title,
          hours: dropDurationMs(task) / 3_600_000,
          grabHours: toScale ? (event.clientY - top) / SHEET.rowHeight : 0,
        },
      })
    },
    onDragEnd: endDrag,
  }
}

/** Makes a folder accept blocks dragged off the sheet. The innermost folder under the pointer wins. */
export function useFolderDrop(folderId: string) {
  const isOver = useDragStore((s) => s.overFolder === folderId)
  const { returnToFolder } = usePGPageActions()
  return {
    'data-drop-over': isOver ? '' : undefined,
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (event.defaultPrevented || !useDragStore.getState().drag?.taskId) return
      event.preventDefault()
      if (!isOver) useDragStore.setState({ overFolder: folderId })
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (isOver && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
        useDragStore.setState({ overFolder: null })
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const taskId = useDragStore.getState().drag?.taskId
      if (event.defaultPrevented || !taskId) return
      event.preventDefault()
      returnToFolder(taskId, folderId)
      endDrag()
    },
  }
}
