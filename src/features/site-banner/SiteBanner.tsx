import type { ReactNode } from 'react'
import { BannerNav } from './BannerNav'
import { u } from './bannerUnits'
import { PidgeyHelp } from './PidgeyHelp'

type SiteBannerProps = {
  /** The page title block, on the left. */
  title: ReactNode
  /** Accessible name of the links' nav landmark; the page has one banner at each end. */
  navLabel: string
  /** Which way the page list opens, so it stays on screen. */
  pageListOpens?: 'down' | 'up'
  /** Color utility for "Pidgey can help!". */
  pidgeyLabelClassName: string
}

/**
 * The full-width band that opens and closes the page: title, Pidgey's help
 * bubbles, and site links. The header and footer around it supply the landmark,
 * the background, and the title.
 */
export function SiteBanner({ title, navLabel, pageListOpens = 'down', pidgeyLabelClassName }: SiteBannerProps) {
  return (
    <div className="@container">
      <div
        className="flex flex-wrap items-center justify-center gap-y-4 py-2"
        style={{ minHeight: u(286), paddingInline: u(30), columnGap: u(50) }}
      >
        <div className="flex min-w-0 flex-col">{title}</div>
        <PidgeyHelp labelClassName={pidgeyLabelClassName} />
        <BannerNav label={navLabel} pageListOpens={pageListOpens} />
      </div>
    </div>
  )
}
