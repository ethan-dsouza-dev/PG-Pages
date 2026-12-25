import { createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPage } from '../../data/mock/pgPage'
import { activePage, collectionOf } from '../../domain/pages'
import { DEFAULT_HOURS, FULL_DAY_HOURS, dayFrom } from '../../domain/timeline'
import { formatDayLabel } from '../../domain/timelineFormat'
import { usePGPageStore } from '../../store/pgPageStore'
import { CategoryBoardSection } from '../category-board/CategoryBoardSection'
import { TaskWindowHost } from '../task-window/TaskWindowHost'
import { SHEET } from './layout'
import { TimelinePanel } from './TimelinePanel'

const sheet = () => screen.getByRole('region', { name: 'Day schedule' })
const column = (name: string) => within(sheet()).getByRole('group', { name })
const deadlines = () => screen.getByRole('region', { name: 'Deadlines' })
const block = (title: string) => within(sheet()).getByRole('button', { name: new RegExp(`^${title}, `) })
const hoursShown = () => within(screen.getByRole('list', { name: 'Hours shown' })).getAllByRole('listitem').map((li) => li.textContent)

/** jsdom has no DataTransfer and drops clientY from drag events. */
function drag(type: 'dragStart' | 'dragOver' | 'drop', target: Element, clientY = 0) {
  const event = createEvent[type](target, { dataTransfer: { setData: () => {}, effectAllowed: '' } })
  Object.defineProperty(event, 'clientY', { value: clientY })
  fireEvent(target, event)
}

describe('TimelinePanel', () => {
  beforeEach(() => {
    usePGPageStore.setState({ ...collectionOf(createMockPage()), dayHours: DEFAULT_HOURS, lastCheck: null })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("opens on today's date, with a column per category", () => {
    render(<TimelinePanel />)
    const { timeZone } = usePGPageStore.getState().pages[0]
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(`Today, ${formatDayLabel(new Date(), timeZone)}`)
    expect(within(column('Productivity')).getByRole('button', { name: /^Pre-reading, / })).toBeInTheDocument()
    expect(within(column('Self-Care')).getByRole('button', { name: /^Clean Kitchen, / })).toBeInTheDocument()
    expect(within(column('Leisure')).getByRole('button', { name: /^Karaoke, / })).toBeInTheDocument()
  })

  it('toggles a task between done and to do', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    expect(block('Pre-reading')).toHaveAttribute('aria-pressed', 'true')
    await user.click(block('Pre-reading'))
    expect(block('Pre-reading')).toHaveAttribute('aria-pressed', 'false')
    await user.keyboard('{Enter}')
    expect(block('Pre-reading')).toHaveAttribute('aria-pressed', 'true')
  })

  it('lists multi-day tasks under Deadlines with due dates, not on the sheet', () => {
    render(<TimelinePanel />)
    expect(within(sheet()).queryByRole('button', { name: /^Weekly FS Project/ })).not.toBeInTheDocument()
    const row = within(deadlines()).getByRole('button', { name: /^Weekly FS Project, / }).closest('li')!
    expect(row).toHaveTextContent(/Next due \w{3} \d+\w{2}Final due \w{3} \d+\w{2}/)
    expect(within(row).getByTestId('deadline-now')).toBeInTheDocument()
  })

  it('opens a phase in the task window, on its subphase panel, and returns focus on close (TW-1.4)', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TimelinePanel />
        <TaskWindowHost />
      </>,
    )
    const phase = screen.getByRole('button', { name: /^Research phase of F101 Assignment/ })

    await user.click(phase)
    const dialog = await screen.findByRole('dialog', { name: 'Edit task' })
    expect(within(dialog).getByRole('textbox', { name: 'Label (optional)' })).toHaveValue('Research')

    // Escape slides back to the task first, then closes (no changes, no prompt).
    await user.keyboard('{Escape}')
    expect(within(dialog).getByRole('textbox', { name: 'Label' })).toHaveValue('F101 Assignment')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(phase).toHaveFocus()
  })

  it('steps through days, naming them relative to today (LP-3.8)', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const { timeZone } = usePGPageStore.getState().pages[0]
    const heading = screen.getByRole('heading', { level: 2 })

    await user.click(screen.getByRole('button', { name: 'See Tomorrow' }))
    expect(heading).toHaveTextContent(/^Tomorrow, /)
    expect(block('Make the bed')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByTestId('now-indicator')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'See Today' }))
    await user.click(screen.getByRole('button', { name: 'See Yesterday' }))
    await user.click(screen.getByRole('button', { name: /^See \w{3} \d/ }))
    expect(heading).toHaveTextContent(formatDayLabel(dayFrom(new Date(), -2, timeZone), timeZone))
  })

  it('shows and hides an hour per press at each end (LP-3.7)', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    // Pre-reading at 7:30 extends the default 8am start.
    expect([hoursShown()[0], hoursShown().at(-1)]).toEqual(['7am', '9pm'])
    expect(screen.getByRole('button', { name: 'Hide the earliest hour' })).toHaveAttribute('aria-disabled', 'true')

    await user.click(screen.getByRole('button', { name: 'Show an earlier hour' }))
    await user.click(screen.getByRole('button', { name: 'Show a later hour' }))
    expect([hoursShown()[0], hoursShown().at(-1)]).toEqual(['6am', '10pm'])

    await user.click(screen.getByRole('button', { name: 'Hide the earliest hour' }))
    await user.click(screen.getByRole('button', { name: 'Hide the latest hour' }))
    expect([hoursShown()[0], hoursShown().at(-1)]).toEqual(['7am', '9pm'])
  })

  it('Unsort Day asks first, then clears the sheet but keeps the tasks (LP-5.4)', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const count = activePage(usePGPageStore.getState()).tasks.length
    await user.click(screen.getByRole('button', { name: 'Unsort Day' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Are you sure?' })
    expect(dialog).toHaveAccessibleDescription(/^All 7 tasks .* stay in their folders/)
    await user.click(within(dialog).getByRole('button', { name: 'Unsort Day' }))

    expect(within(sheet()).queryByRole('button', { name: /today to/ })).not.toBeInTheDocument()
    expect(activePage(usePGPageStore.getState()).tasks).toHaveLength(count)
    expect(within(deadlines()).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Unsort Day' })).toBeDisabled()
  })

  it('Z un-checks the last checked task, but not while typing or in a dialog (LP-6.14)', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TimelinePanel />
        <input aria-label="Elsewhere" />
      </>,
    )
    await user.click(block('Karaoke'))
    await user.type(screen.getByRole('textbox', { name: 'Elsewhere' }), 'z')
    expect(block('Karaoke')).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Check All' }))
    await user.keyboard('z')
    await user.keyboard('{Escape}')
    expect(block('Karaoke')).toHaveAttribute('aria-pressed', 'true')

    await user.keyboard('z')
    expect(block('Karaoke')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('status')).toHaveTextContent('Karaoke is back to to do')
    // Only the last check is undone.
    await user.keyboard('z')
    expect(block('Pre-reading')).toHaveAttribute('aria-pressed', 'true')
  })

  it('drags a block to a new time, a chip onto the sheet, and a block back to a folder (LP-6.13)', () => {
    render(
      <>
        <TimelinePanel />
        <CategoryBoardSection boardId="board-leisure" />
      </>,
    )
    // The sheet starts at 7am, and jsdom puts every element's top at 0.
    drag('dragStart', block('Karaoke'))
    drag('dragOver', column('Leisure'), 3 * SHEET.rowHeight)
    expect(screen.getByTestId('drop-preview')).toHaveTextContent('10am Karaoke')
    drag('drop', column('Leisure'), 3 * SHEET.rowHeight)
    expect(block('Karaoke')).toHaveAccessibleName(/10:00 AM today to 12:00 PM today/)
    expect(screen.queryByTestId('drop-preview')).not.toBeInTheDocument()

    const board = document.querySelector<HTMLElement>('[data-board-theme="leisure"].\\@container')!
    const chip = within(board).getAllByRole('button', { name: 'Clean your room' }).find((b) => b.draggable)!
    drag('dragStart', chip)
    drag('dragOver', column('Leisure'), 6 * SHEET.rowHeight)
    drag('drop', column('Leisure'), 6 * SHEET.rowHeight)
    expect(within(column('Leisure')).getByRole('button', { name: /^Clean your room, 1:00 PM today to 2:00 PM today/ })).toBeInTheDocument()

    const folder = within(board).getByRole('group', { name: 'Cleaning Day' })
    drag('dragStart', block('Karaoke'))
    drag('dragOver', folder)
    expect(folder).toHaveAttribute('data-drop-over')
    drag('drop', folder)
    expect(folder).not.toHaveAttribute('data-drop-over')
    expect(within(sheet()).queryByRole('button', { name: /^Karaoke, / })).not.toBeInTheDocument()
  })

  it('renders the views and Select Task(s) as placeholders and Add Timed Task as a real button', () => {
    render(<TimelinePanel />)
    expect(screen.getByRole('button', { name: 'Add Timed Task' })).not.toHaveAttribute('aria-disabled')
    for (const name of ['See Month', 'See Week', 'Select Task(s)']) {
      expect(screen.getByRole('button', { name: `${name}, coming soon` })).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it('keeps All Day and untimed tasks off the sheet and lists them in the All Day popover', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    expect(within(sheet()).queryByRole('button', { name: /birthday|Pay rent/ })).not.toBeInTheDocument()

    // The boards' daily routines are on today's schedule too, so the count depends on the weekday.
    const allDay = screen.getByRole('button', { name: /^All Day \(\d+\)$/ })
    await user.click(allDay)
    const popover = screen.getByRole('dialog', { name: /All Day: Today/ })
    expect(popover).toHaveTextContent("Grandma's birthday")
    expect(popover).toHaveTextContent('Pay rent, done')
    expect(popover).not.toHaveTextContent('Return library books')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(allDay).toHaveFocus()
  })

  it('hides the now indicator outside the visible hours', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const lateNight = new Date()
    lateNight.setHours(23, 30, 0, 0)
    vi.setSystemTime(lateNight)
    usePGPageStore.setState(collectionOf(createMockPage()))

    const { unmount } = render(<TimelinePanel />)
    expect(screen.queryByTestId('now-indicator')).not.toBeInTheDocument()
    unmount()

    usePGPageStore.setState({ dayHours: FULL_DAY_HOURS })
    render(<TimelinePanel />)
    expect(screen.getByTestId('now-indicator')).toBeInTheDocument()
  })
})
