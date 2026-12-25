import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPage } from '../../data/mock/pgPage'
import { usePGPageStore } from '../../store/pgPageStore'
import { TaskWindowHost } from '../task-window/TaskWindowHost'
import { TaskContextMenu } from './TaskContextMenu'
import { TimelinePanel } from './TimelinePanel'
import { activePage, collectionOf } from '../../domain/pages'

/** A task on the sheet or under Deadlines (some are also listed off the schedule). */
const findBar = (title: string) =>
  ['Day schedule', 'Deadlines']
    .map((name) => within(screen.getByRole('region', { name })).queryByRole('button', { name: new RegExp(`^${title}, `) }))
    .find((bar) => bar !== null)
const taskBar = (title: string) => {
  const bar = findBar(title)
  if (!bar) throw new Error(`No bar for "${title}"`)
  return bar
}

const storedTask = (id: string) => activePage(usePGPageStore.getState()).tasks.find((t) => t.id === id)

async function openMenu(user: ReturnType<typeof userEvent.setup>, bar: Element) {
  await user.pointer({ keys: '[MouseRight]', target: bar })
  return screen.getByRole('menu', { name: /^Actions for / })
}

describe('task context menu', () => {
  beforeEach(() => {
    usePGPageStore.setState(collectionOf(createMockPage()))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists Edit, Create new instance, See instances, Duplicate, Move, Remove, Delete in order', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const menu = await openMenu(user, taskBar('Weekly FS Project'))

    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual([
      'Edit',
      'Create new instance',
      'See instances',
      'Duplicate',
      'Move to next day',
      'Remove',
      'Delete',
    ])
  })

  it('opens from the keyboard with Shift+F10', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    taskBar('Weekly FS Project').focus()

    await user.keyboard('{Shift>}{F10}{/Shift}')
    expect(screen.getByRole('menu', { name: 'Actions for Weekly FS Project' })).toBeInTheDocument()
  })

  it('Duplicate opens the window filled in, and Save adds a new task (LP-6.8)', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TimelinePanel />
        <TaskWindowHost />
      </>,
    )
    const before = activePage(usePGPageStore.getState()).tasks.length
    const menu = await openMenu(user, taskBar('Weekly FS Project'))

    await user.click(within(menu).getByRole('menuitem', { name: 'Duplicate' }))
    const dialog = await screen.findByRole('dialog', { name: 'Duplicate task' })
    expect(within(dialog).getByRole('textbox', { name: 'Label' })).toHaveValue('Weekly FS Project')

    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const tasks = activePage(usePGPageStore.getState()).tasks
    expect(tasks).toHaveLength(before + 1)
    expect(tasks.filter((t) => t.title === 'Weekly FS Project' && !t.unscheduled)).toHaveLength(2)
  })

  it('Edit opens the window with the saved values (LP-6.6)', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TimelinePanel />
        <TaskWindowHost />
      </>,
    )
    const menu = await openMenu(user, taskBar('Pre-reading'))
    await user.click(within(menu).getByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit task' })
    expect(within(dialog).getByRole('textbox', { name: 'Label' })).toHaveValue('Pre-reading')
    // The tab can't change while editing (TW-2.3).
    expect(within(dialog).getByRole('tab', { name: 'Goal' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('Remove takes the task off the timeline but keeps it in the page', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const menu = await openMenu(user, taskBar('Weekly FS Project'))

    await user.click(within(menu).getByRole('menuitem', { name: 'Remove' }))
    expect(findBar('Weekly FS Project')).toBeUndefined()
    expect(storedTask('weekly-fs-project')).toMatchObject({ unscheduled: true })
    expect(screen.getByRole('region', { name: 'Deadlines' })).toHaveFocus()
  })

  it('Move to tomorrow moves just that occurrence and says so (LP-6.15)', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const before = storedTask('make-bed-1')!
    const menu = await openMenu(user, taskBar('Make the bed'))
    await user.click(within(menu).getByRole('menuitem', { name: 'Move to tomorrow' }))

    expect(findBar('Make the bed')).toBeUndefined()
    expect(Date.parse(storedTask('make-bed-1')!.start)).toBeGreaterThan(Date.parse(before.start))
    expect(storedTask('make-bed-0')!.start < before.start).toBe(true)
    expect(screen.getByRole('status')).toHaveTextContent(/^Make the bed moved to \w{3} \d+/)
    expect(screen.getByRole('region', { name: 'Day schedule' })).toHaveFocus()
  })

  it('moves and announces from a menu outside the timeline, such as a board chip', async () => {
    const user = userEvent.setup()
    render(
      <>
        <TimelinePanel />
        <TaskContextMenu task={storedTask('karaoke')!} onRemove={() => {}} onRequestDelete={() => {}}>
          <button type="button">Board chip</button>
        </TaskContextMenu>
      </>,
    )
    const menu = await openMenu(user, screen.getByRole('button', { name: 'Board chip' }))
    await user.click(within(menu).getByRole('menuitem', { name: 'Move to tomorrow' }))
    expect(findBar('Karaoke')).toBeUndefined()
    expect(screen.getByRole('status')).toHaveTextContent(/^Karaoke moved to /)
  })

  it('greys out Remove for a task that is no longer upcoming', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    await user.click(screen.getByRole('button', { name: 'See Yesterday' }))
    // Yesterday's "Make the bed" instance has already ended.
    const menu = await openMenu(user, taskBar('Make the bed'))

    const remove = within(menu).getByRole('menuitem', { name: 'Remove' })
    expect(remove).toHaveAttribute('aria-disabled', 'true')
    await user.click(remove)
    expect(storedTask('make-bed-0')?.unscheduled).toBeUndefined()
  })

  it('Delete → Cancel keeps the task and returns focus to it', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const bar = taskBar('Weekly FS Project')
    bar.focus()
    await user.keyboard('{Shift>}{F10}{/Shift}')

    await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Are you sure?' })
    expect(dialog).toHaveAccessibleDescription('Your task will be permanently deleted.')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(storedTask('weekly-fs-project')).toBeDefined()
    expect(taskBar('Weekly FS Project')).toHaveFocus()
  })

  it('Delete → Proceed removes the task from the page data', async () => {
    const user = userEvent.setup()
    render(<TimelinePanel />)
    const menu = await openMenu(user, taskBar('Weekly FS Project'))

    await user.click(within(menu).getByRole('menuitem', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Proceed' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(storedTask('weekly-fs-project')).toBeUndefined()
    expect(findBar('Weekly FS Project')).toBeUndefined()
    expect(screen.getByRole('region', { name: 'Deadlines' })).toHaveFocus()
  })
})
