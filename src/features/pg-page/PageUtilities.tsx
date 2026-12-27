import { usePageMeta } from '../../store/pgPageStore'
import { TextLink } from '../../ui'
import { DeleteAccountLink, SignOutLink } from '../auth'
import { SyncStatusLine } from '../local-save/SyncStatusLine'

// PLACEHOLDER(04): the export links wait on user stories.
const exportLinks = ['Export to Sheets', 'Export to Calendar', 'Export Additions to Calendar']

/** The row under the banner: version, account and privacy on the left, exports on the right. */
export function PageUtilities() {
  const { version } = usePageMeta()

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-10 gap-y-2 text-meta">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <span>Version {version}</span>
        {/* PLACEHOLDER(04): version history */}
        <TextLink size="meta" placeholder>
          visit other versions
        </TextLink>
        <SignOutLink />
        <SyncStatusLine />
        <DeleteAccountLink />
        <TextLink size="meta" href="/privacy.html">
          Privacy
        </TextLink>
      </div>
      <nav aria-label="Page actions">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {exportLinks.map((label) => (
            <li key={label}>
              <TextLink size="meta" placeholder>
                {label}
              </TextLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
