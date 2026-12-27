import type { ReactNode } from 'react'
import { useLocalSaveStatus, useLocalSaveStore, useSaveProblem } from '../../store/localSave'
import { LoadingScreen, TextLink } from '../../ui'
import { SignOutLink } from '../auth'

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

/** BE-4.3: a new device that couldn't download the account's pages. Never the demo page, which could look like data loss. */
function DownloadFailed() {
  const retry = useLocalSaveStore((s) => s.retry)
  return (
    <main className="grid min-h-dvh place-items-center bg-surface-page px-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <p role="alert" className="text-label">
          Couldn't load your pages. Check your connection and try again.
        </p>
        <div className="flex flex-wrap justify-center gap-6">
          <TextLink size="label" onClick={() => retry?.()}>
            Try again
          </TextLink>
          <SignOutLink />
        </div>
      </div>
    </main>
  )
}

/** LS-3.1: shows the page only once saved data is loaded, so demo data never flashes first. */
export function LocalSaveGate({ children }: { children: ReactNode }) {
  const status = useLocalSaveStatus()

  if (status === 'loading') return <LoadingScreen>Loading your pages…</LoadingScreen>
  if (status === 'download-failed') return <DownloadFailed />
  return (
    <>
      {children}
      <SaveNotice />
    </>
  )
}
