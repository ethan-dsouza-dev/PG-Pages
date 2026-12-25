import { flushSync } from 'react-dom'
import { usePageCollectionActions } from '../../store/pgPageStore'
import { TextLink } from '../../ui'
import { u } from './bannerUnits'
import { PAGE_NAME_INPUT_ID } from './pageNameInput'
import { PageSwitcher } from './PageSwitcher'

// PLACEHOLDER: these pages don't exist yet. Listed column by column, as in the design.
const upcomingLinks = ['Customize', 'Posters', 'Profile', 'Settings', 'About Us', 'Contact']

/** The banner's links: two rows that fill column by column, or two columns on narrow screens. */
export function BannerNav({ label, pageListOpens }: { label: string; pageListOpens: 'down' | 'up' }) {
  const { createPage } = usePageCollectionActions()

  // LP-2.2: the new page starts as "Untitled"; focus its name so the user can type one.
  const onNewPage = () => {
    flushSync(createPage)
    const input = document.getElementById(PAGE_NAME_INPUT_ID)
    if (input instanceof HTMLInputElement) {
      input.focus()
      input.select()
    }
  }

  return (
    <nav aria-label={label} className="grow pb-2 font-banner">
      <ul
        className="grid grid-cols-2 items-center justify-around justify-items-center gap-x-6 whitespace-nowrap @xl:grid-flow-col @xl:grid-cols-none @xl:grid-rows-2"
        style={{ rowGap: u(65) }}
      >
        <li>
          <TextLink size="banner" onClick={onNewPage}>
            New PG Page
          </TextLink>
        </li>
        <li>
          <PageSwitcher opens={pageListOpens} />
        </li>
        {upcomingLinks.map((link) => (
          <li key={link}>
            <TextLink size="banner" placeholder>
              {link}
            </TextLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
