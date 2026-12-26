import { displayName } from '../../domain/pages'
import { usePageMeta } from '../../store/pgPageStore'
import { pageNameStyle, SiteBanner, Wordmark } from '../site-banner'

/**
 * The yellow banner that ends the page (the `contentinfo` landmark, rendered
 * after `<main>`). It repeats the header's links, and shows the page name
 * (LP-2.1, LP-9.3) as plain text, read from the same page meta so the two never
 * disagree.
 */
export function PageFooter() {
  const { name } = usePageMeta()

  return (
    <footer className="bg-surface-footer">
      <SiteBanner
        navLabel="Footer"
        pageListOpens="up"
        pidgeyLabelClassName="text-text-pidgey-on-footer"
        title={
          <p className="font-display text-banner-title">
            <span className="block truncate" style={pageNameStyle}>
              {displayName({ name })}
            </span>{' '}
            <Wordmark />
          </p>
        }
      />
    </footer>
  )
}
