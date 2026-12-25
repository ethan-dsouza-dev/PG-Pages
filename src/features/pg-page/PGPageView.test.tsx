import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMockPage } from '../../data/mock/pgPage'
import { collectionOf } from '../../domain/pages'
import { usePGPageStore } from '../../store/pgPageStore'
import { PGPageView } from './PGPageView'

const pressed = (name: string | RegExp) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed')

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

  it('renders the export links as placeholders and the page links as live, inside a labeled nav', () => {
    render(<PGPageView />)
    const nav = screen.getByRole('navigation', { name: 'Page actions' })
    const links = within(nav).getAllByRole('button')
    expect(links.map((l) => l.textContent)).toEqual([
      'Export to Sheets, coming soon',
      'Export to Calendar, coming soon',
      'Export Additions to Calendar, coming soon',
      'New PG Page',
      'Your PG Pages▾',
    ])
    for (const link of links.slice(0, 3)) expect(link).toHaveAttribute('aria-disabled', 'true')
    for (const link of links.slice(3)) expect(link).not.toHaveAttribute('aria-disabled')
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
    expect(pressed(/^Weekly FS Project, /)).toBe('true')
    expect(pressed(/^Power Lunch/)).toBe('true')
    expect(pressed('Pass F101')).toBe('false')

    await confirm('Reset Checks', 'Reset Checks')
    for (const chip of dayChips()) expect(chip).toHaveAttribute('aria-pressed', 'false')
    expect(pressed(/^Weekly FS Project, /)).toBe('false')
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
    expect(pressed('Clean your room')).toBe('false')
  })

  it('renders Select Task(s) as a placeholder', () => {
    render(<PGPageView />)
    expect(screen.getByRole('button', { name: 'Select Task(s), coming soon' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})
