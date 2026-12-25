import logo from '../../assets/header/logo.svg'
import { DEFAULT_PAGE_NAME, PAGE_NAME_MAX_LENGTH, displayName } from '../../domain/pages'
import { usePageCollectionActions, usePageMeta } from '../../store/pgPageStore'
import { HeaderNav } from './HeaderNav'
import { u } from './headerUnits'
import { PAGE_NAME_INPUT_ID } from './pageNameInput'
import { PidgeyHelp } from './PidgeyHelp'

/**
 * The full-width teal banner: page title, Pidgey's help bubbles, and site links.
 * The title's first line is a text box for the page's name (LP-2.1); the h1
 * still reads as the full title, e.g. "Jake's First PG Page", so the section
 * stays labelled by it.
 */
export function PageHeader({ titleId }: { titleId?: string }) {
  const { name } = usePageMeta()
  const { renamePage } = usePageCollectionActions()

  return (
    <header className="@container bg-surface-header">
      <div
        className="flex flex-wrap items-center justify-center gap-y-4 py-2"
        style={{ minHeight: u(286), paddingInline: u(30), columnGap: u(50) }}
      >
        <div className="flex min-w-0 flex-col">
          <label htmlFor={PAGE_NAME_INPUT_ID} className="sr-only">
            Page name
          </label>
          <input
            id={PAGE_NAME_INPUT_ID}
            type="text"
            value={name}
            onChange={(e) => renamePage(e.target.value)}
            placeholder={DEFAULT_PAGE_NAME}
            maxLength={PAGE_NAME_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            className="interactive field-sizing-content cursor-text border-b-2 border-transparent bg-transparent font-display text-header-title font-normal text-ellipsis hover:border-border-strong focus:border-border-strong"
            style={{ marginLeft: u(10), minWidth: u(396), maxWidth: u(560) }}
          />
          <h1
            id={titleId}
            className="flex items-center font-display text-header-title font-bold whitespace-nowrap"
            style={{ gap: u(16) }}
          >
            <img src={logo} alt="" style={{ width: u(73.95), height: u(62) }} />
            <span>
              <span className="sr-only">{displayName({ name })}</span> PG Page
            </span>
          </h1>
        </div>
        <PidgeyHelp />
        <HeaderNav />
      </div>
    </header>
  )
}
