import { create } from 'zustand'

/** The latest move to another day (LP-3.17). `start` is the task's new start (ISO). */
type MoveNotice = { title: string; start: string }

/**
 * Tasks can be moved from the sheet, the folder, and the category boards. All
 * report here, and TimelinePanel announces it in its status region.
 */
export const useMoveNotice = create<{ notice: MoveNotice | null }>(() => ({ notice: null }))

export const announceMove = (title: string, start: string | null) => {
  if (start) useMoveNotice.setState({ notice: { title, start } })
}
