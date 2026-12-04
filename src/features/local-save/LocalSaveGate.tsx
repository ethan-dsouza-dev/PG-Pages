import type { ReactNode } from 'react'
import { useLocalSaveStatus, useSaveProblem } from '../../store/localSave'

/** LS-6.1 / LS-6.2: a non-blocking notice while changes can't be saved. */
export function SaveNotice() {
  const problem = useSaveProblem()
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      {problem && (
        <p className="pointer-events-auto rounded-lg border-2 border-border-strong bg-surface-base px-4 py-2 text-meta text-text shadow-lift">
          Changes couldn't be saved on this device.
        </p>
      )}
    </div>
  )
}

/** LS-3.1: shows the page only once saved data is loaded, so demo data never flashes first. */
export function LocalSaveGate({ children }: { children: ReactNode }) {
  const status = useLocalSaveStatus()

  if (status === 'loading') {
    return (
      <main className="grid min-h-dvh place-items-center bg-surface-page" aria-busy="true">
        <p className="text-meta">Loading your pages…</p>
      </main>
    )
  }
  return (
    <>
      {children}
      <SaveNotice />
    </>
  )
}
