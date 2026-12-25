import { useRef, useState } from 'react'
import { formatResetTime } from '../../domain/dailyReset'
import { usePGPageActions, useResetTime } from '../../store/pgPageStore'
import { TextLink } from '../../ui'
import { ResetTimeDialog } from './ResetTimeDialog'

/** Change Reset Time (LP-5.2). The other day actions are in the day sheet's header. */
export function DayActions() {
  const { setResetTime } = usePGPageActions()
  const resetTime = useResetTime()
  const [announcement, setAnnouncement] = useState('')
  const [resetTimeOpen, setResetTimeOpen] = useState(false)
  const resetTimeTrigger = useRef<HTMLButtonElement>(null)

  return (
    <div className="flex justify-end">
      <TextLink ref={resetTimeTrigger} size="meta" onClick={() => setResetTimeOpen(true)}>
        Change Reset Time
      </TextLink>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <ResetTimeDialog
        open={resetTimeOpen}
        resetTime={resetTime}
        onOpenChange={setResetTimeOpen}
        returnFocusRef={resetTimeTrigger}
        onSave={(next) => {
          setResetTime(next, new Date())
          setResetTimeOpen(false)
          setAnnouncement(`Daily reset time set to ${formatResetTime(next)}`)
        }}
      />
    </div>
  )
}
