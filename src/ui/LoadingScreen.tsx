import type { ReactNode } from 'react'

/** Fills the page while something it needs is loading. */
export function LoadingScreen({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-surface-page" aria-busy="true">
      <p className="text-meta">{children}</p>
    </main>
  )
}
