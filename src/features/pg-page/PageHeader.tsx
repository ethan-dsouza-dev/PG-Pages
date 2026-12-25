import { DEFAULT_PAGE_NAME, PAGE_NAME_MAX_LENGTH, displayName } from '../../domain/pages'
import { usePageCollectionActions, usePageMeta } from '../../store/pgPageStore'
import { PAGE_NAME_INPUT_ID, pageNameStyle, SiteBanner, Wordmark } from '../site-banner'

/**
 * The teal banner that opens the page. The title's first line is a text box for
 * the page's name (LP-2.1); the h1 still reads as the full title, e.g.
 * "Jake's First PG Page", so the section stays labelled by it.
 */
export function PageHeader({ titleId }: { titleId?: string }) {
  const { name } = usePageMeta()
  const { renamePage } = usePageCollectionActions()

  return (
    <header className="bg-surface-header">
      <SiteBanner
        navLabel="Main"
        pidgeyLabelClassName="text-text-on-accent"
        title={
          <>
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
              className="interactive field-sizing-content cursor-text border-b-2 border-transparent bg-transparent font-display text-banner-title font-normal text-ellipsis hover:border-border-strong focus:border-border-strong"
              style={pageNameStyle}
            />
            <h1 id={titleId} className="font-display text-banner-title">
              <span className="sr-only">{displayName({ name })}</span> <Wordmark />
            </h1>
          </>
        }
      />
    </header>
  )
}
