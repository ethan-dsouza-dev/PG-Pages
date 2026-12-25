import type { KeyboardEvent } from 'react'

/* Keyboard and focus helpers for tasks on the day sheet and in the Special Tasks tab. */

/** Shift+F10 and the context-menu key open the menu from the keyboard. */
function isContextMenuKey(event: { key: string; shiftKey: boolean }): boolean {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
}

/**
 * Opens a focused task's context menu by dispatching a contextmenu event at its
 * bottom-left corner (Radix positions the menu at the event's coordinates, and
 * native keyboard contextmenu coordinates vary by browser).
 */
function openContextMenuFromKeyboard(trigger: Element): void {
  const rect = trigger.getBoundingClientRect()
  trigger.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: Math.min(rect.left + 8, rect.right),
      clientY: rect.bottom,
    }),
  )
}

/** Keys for a role="button" task: Enter/Space runs `action`, the menu keys open its menu. */
export function taskKeys(action: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (isContextMenuKey(event)) {
      event.preventDefault()
      openContextMenuFromKeyboard(event.currentTarget)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      action()
    }
  }
}

/** Moves focus to the region (the sheet, a task box, or Deadlines) that contains `el`, before `el` unmounts. */
export function focusTaskRegion(el: Element | null): void {
  el?.closest<HTMLElement>('[data-task-region]')?.focus()
}
