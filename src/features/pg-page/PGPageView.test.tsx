import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMockPage } from '../../data/mock/pgPage'
import { collectionOf } from '../../domain/pages'
import { usePGPageStore } from '../../store/pgPageStore'
import { PGPageView } from './PGPageView'

const pressed = (name: string | RegExp) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed')

/** Under Deadlines, on the tab that may be closed. */
const deadlinePressed = (name: RegExp) =>
  within(document.getElementById('deadlines-title')!.closest('section')!)
    .getByRole('button', { name, hidden: true })
    .getAttribute('aria-pressed')

const openTab = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole('tab', { name }))

describe('PGPageView', () => {
  beforeEach(() => {
    usePGPageStore.setState(collectionOf(createMockPage()))
  })

  it('is a section labelled by its one h1, the full page title', () => {
    render(<PGPageView />)
    expect(screen.queryByRole('main')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: "Jake's First PG Page" })).toHaveClass('bg-surface-page')
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveAccessibleName("Jake's First PG Page")
  })

  it('shows the version', () => {
    render(<PGPageView />)
    expect(screen.getByText('Version 1')).toBeInTheDocument()
  })

  it('renders the header links in a labeled nav, live only where the page exists', () => {
    render(<PGPageView />)
    const links = within(screen.getByRole('navigation', { name: 'Main' }))
      .getAllByRole('button')
      .filter((l) => l.closest('[hidden]') === null)
    expect(links.map((l) => l.textContent)).toEqual([
      'New PG Page',
      'Other PG Pages▾',
      'Customize, coming soon',
      'Posters, coming soon',
      'Profile, coming soon',
      'Settings, coming soon',
      'About Us, coming soon',
      'Contact, coming soon',
    ])
    for (const link of links.slice(0, 2)) expect(link).not.toHaveAttribute('aria-disabled')
    for (const link of links.slice(2)) expect(link).toHaveAttribute('aria-disabled', 'true')
  })

  it("renders Pidgey's three offers as placeholders in a labeled group", () => {
    render(<PGPageView />)
    const pidgey = screen.getByRole('group', { name: 'Pidgey can help!' })
    for (const name of ['How do I use my PG Page?', 'Help me Plan my Day!', 'Help me Reach a goal!']) {
      expect(within(pidgey).getByRole('button', { name: `${name}, coming soon` })).toHaveAttribute(
        'aria-disabled',
        'true',
      )
    }
  })

  it('renders the export links as placeholders, inside a labeled nav', () => {
    render(<PGPageView />)
    const links = within(screen.getByRole('navigation', { name: 'Page actions' })).getAllByRole('button')
    expect(links.map((l) => l.textContent)).toEqual([
      'Export to Sheets, coming soon',
      'Export to Calendar, coming soon',
      'Export Additions to Calendar, coming soon',
    ])
    for (const link of links) expect(link).toHaveAttribute('aria-disabled', 'true')
  })

  it('renders "visit other versions" as a placeholder', () => {
    render(<PGPageView />)
    expect(screen.getByRole('button', { name: 'visit other versions, coming soon' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('Check All and Reset Checks ask first, then act on today and its day goals only', async () => {
    const user = userEvent.setup()
    render(<PGPageView />)
    await openTab(user, 'Goals & Values')
    const day = screen.getByRole('region', { name: 'Goals for the day' })
    // Every button in the section except the trailing "+" placeholder.
    const dayChips = () => within(day).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))
    const confirm = async (action: string, choice: string) => {
      await user.click(screen.getByRole('button', { name: action }))
      const dialog = screen.getByRole('alertdialog', { name: 'Are you sure?' })
      await user.click(within(dialog).getByRole('button', { name: choice }))
    }

    await confirm('Check All', 'Cancel')
    expect(pressed('Clean your room')).toBe('false')

    await confirm('Check All', 'Check All')
    for (const chip of dayChips()) expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(deadlinePressed(/^Weekly FS Project, /)).toBe('true')
    expect(pressed(/^Power Lunch/)).toBe('true')
    expect(pressed('Pass F101')).toBe('false')

    await confirm('Reset Checks', 'Reset Checks')
    for (const chip of dayChips()) expect(chip).toHaveAttribute('aria-pressed', 'false')
    expect(deadlinePressed(/^Weekly FS Project, /)).toBe('false')
    expect(pressed(/^Pre-reading, /)).toBe('false')
    // Completed month goals and yesterday's tasks are untouched.
    expect(pressed('Gym 12 times')).toBe('true')
    await user.click(screen.getByRole('button', { name: 'See Yesterday' }))
    expect(pressed(/^Make the bed, /)).toBe('true')
  })

  it('leaves day goals alone when Check All is used on another day', async () => {
    const user = userEvent.setup()
    render(<PGPageView />)
    await user.click(screen.getByRole('button', { name: 'See Tomorrow' }))
    await user.click(screen.getByRole('button', { name: 'Check All' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Check All' }))
    expect(pressed(/^Make the bed, /)).toBe('true')
    await openTab(user, 'Goals & Values')
    expect(pressed('Clean your room')).toBe('false')
  })

  it('puts the goals on the second tab of the folder, Special Tasks first (LP-3.18)', async () => {
    const user = userEvent.setup()
    render(<PGPageView />)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Special Tasks', 'Goals & Values'])
    expect(screen.getByRole('region', { name: 'Deadlines' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Goals for the day' })).not.toBeInTheDocument()

    await openTab(user, 'Goals & Values')
    const panel = screen.getByRole('tabpanel', { name: 'Goals & Values' })
    expect(within(panel).getByRole('region', { name: 'Goals for the day' })).toBeInTheDocument()
    expect(within(panel).getByRole('region', { name: 'Themes and Values for the month' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Deadlines' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change Reset Time' })).toBeInTheDocument()
  })

  it('renders Select Task(s) as a placeholder', () => {
    render(<PGPageView />)
    expect(screen.getByRole('button', { name: 'Select Task(s), coming soon' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})
