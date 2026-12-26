import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FolderTabs } from './FolderTabs'

const renderTabs = () =>
  render(
    <FolderTabs
      label="Folder"
      tabs={[
        { id: 'one', label: 'One', content: <input aria-label="Note" /> },
        { id: 'two', label: 'Two', content: 'Second page' },
      ]}
    />,
  )
const tab = (name: string) => screen.getByRole('tab', { name })

describe('FolderTabs', () => {
  it('opens the first tab, and another on click, keeping closed pages as they were', async () => {
    const user = userEvent.setup()
    renderTabs()
    expect(screen.getByRole('tablist', { name: 'Folder' })).toBeInTheDocument()
    expect(tab('One')).toHaveAttribute('aria-selected', 'true')
    await user.type(screen.getByRole('textbox', { name: 'Note' }), 'hi')

    await user.click(tab('Two'))
    expect(tab('One')).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tabpanel', { name: 'Two' })).toHaveTextContent('Second page')
    expect(screen.queryByRole('tabpanel', { name: 'One' })).not.toBeInTheDocument()
    expect(tab('Two')).toHaveAttribute('aria-controls', screen.getByRole('tabpanel').id)

    await user.click(tab('One'))
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('hi')
  })

  it('moves with the arrow keys, Home and End, with one tab stop', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.tab()
    expect(tab('One')).toHaveFocus()
    expect(tab('Two')).toHaveAttribute('tabindex', '-1')
    for (const [key, name] of [
      ['ArrowRight', 'Two'],
      ['ArrowRight', 'One'],
      ['ArrowLeft', 'Two'],
      ['Home', 'One'],
      ['End', 'Two'],
    ]) {
      await user.keyboard(`{${key}}`)
      expect(tab(name)).toHaveFocus()
      expect(tab(name)).toHaveAttribute('aria-selected', 'true')
    }
    expect(tab('One')).toHaveAttribute('tabindex', '-1')
  })
})
