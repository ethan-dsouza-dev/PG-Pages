import { useEffect } from 'react'
import { activePage } from '../../domain/pages'
import { usePGPageStore } from '../../store/pgPageStore'

/** Places where Z is typing or belongs to something on top of the page. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select') !== null)
const isCovered = () => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null

/** LP-6.14: Z un-checks the task checked last, from anywhere on the page. */
export function useUndoCheck(onUndo: (title: string) => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (isTyping(event.target) || isCovered()) return
      const { lastCheck, undoLastCheck, ...state } = usePGPageStore.getState()
      const page = activePage(state)
      const task = lastCheck?.pageId === page.id ? page.tasks.find((t) => t.id === lastCheck.taskId) : undefined
      if (!task?.completed) return
      undoLastCheck()
      onUndo(task.title)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onUndo])
}
