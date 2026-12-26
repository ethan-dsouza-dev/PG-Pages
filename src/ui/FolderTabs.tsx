import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'

type FolderTab = { id: string; label: string; content: ReactNode }

type FolderTabsProps = {
  /** Accessible name of the tab list. */
  label: string
  /** The first one starts open. */
  tabs: readonly FolderTab[]
}

/**
 * A paper folder with a tab per page. Arrow keys, Home and End move between
 * tabs and open them. Closed pages stay mounted, so they keep their state.
 */
export function FolderTabs({ label, tabs }: FolderTabsProps) {
  const baseId = useId()
  const [openId, setOpenId] = useState(tabs[0]?.id)
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  const onKeyDown = (event: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === openId)
    const target: Record<string, number> = {
      ArrowRight: (at + 1) % tabs.length,
      ArrowLeft: (at - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    if (!(event.key in target)) return
    event.preventDefault()
    const next = tabs[target[event.key]]
    setOpenId(next.id)
    buttons.current.get(next.id)?.focus()
  }

  return (
    <div className="@container">
      <div role="tablist" aria-label={label} className="relative z-1 flex">
        {tabs.map((tab) => {
          const open = tab.id === openId
          return (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) buttons.current.set(tab.id, el)
                else buttons.current.delete(tab.id)
              }}
              type="button"
              role="tab"
              id={`${baseId}-${tab.id}-tab`}
              aria-controls={`${baseId}-${tab.id}-panel`}
              aria-selected={open}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpenId(tab.id)}
              onKeyDown={onKeyDown}
              className={cx(
                // Tabs overlap the page's top border. The open one has no bottom border, so it runs into its page.
                'interactive relative -mb-[3px] flex-1 rounded-t-panel border-3 border-border-strong px-3 pt-3.5 font-banner text-meta focus-visible:z-1 @2xl:flex-none @2xl:basis-[27%] @2xl:text-label',
                open
                ? // The strip hides the hairline a zoomed browser can leave at the seam.
                  'border-b-0 bg-surface-folder pb-[calc(0.875rem+3px)] after:absolute after:inset-x-0 after:-bottom-px after:h-1 after:bg-surface-folder'
                : 'bg-folder-tab-inactive pb-3.5',
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${baseId}-${tab.id}-panel`}
          aria-labelledby={`${baseId}-${tab.id}-tab`}
          hidden={tab.id !== openId}
          className="rounded-panel rounded-tl-none border-3 border-border-strong bg-surface-folder px-4 py-8 @2xl:px-[4.8%]"
        >
          {tab.content}
        </div>
      ))}
    </div>
  )
}
