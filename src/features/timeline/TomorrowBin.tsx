import { useState } from 'react'
import { usePGPageActions } from '../../store/pgPageStore'
import { endDrag, useDragStore } from './dragTask'
import { announceMove } from './moveNotice'

/**
 * LP-3.17: a task dropped here moves to the day after its own. The task menu's
 * "Move to tomorrow" does the same without dragging.
 */
export function TomorrowBin() {
  const { moveToNextDay } = usePGPageActions()
  const drag = useDragStore((s) => s.drag)
  const [over, setOver] = useState(false)

  return (
    <section
      aria-labelledby="tomorrow-bin-title"
      // `over` outlives an interrupted drag, so it only counts while one is on.
      data-drop-over={drag && over ? '' : undefined}
      onDragOver={(event) => {
        if (!drag) return
        event.preventDefault()
        if (!over) setOver(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(event) => {
        if (!drag) return
        event.preventDefault()
        announceMove(drag.title, moveToNextDay(drag))
        setOver(false)
        endDrag()
      }}
      className="flex min-w-0 flex-col gap-5 border-3 border-border-strong bg-surface-bin px-2 py-5 text-center font-banner data-drop-over:outline-4 data-drop-over:-outline-offset-8 data-drop-over:outline-border-strong data-drop-over:outline-dashed"
    >
      <h3
        id="tomorrow-bin-title"
        className="rounded-chip bg-bin-title px-1 py-1.5 text-label leading-tight text-text-on-accent"
      >
        Tomorrow Bin
      </h3>
      <p className="rounded-chip bg-bin-note px-2 py-3 text-caption">
        Not enough time? <span className="block">Do it Tomorrow!</span>
      </p>
    </section>
  )
}
