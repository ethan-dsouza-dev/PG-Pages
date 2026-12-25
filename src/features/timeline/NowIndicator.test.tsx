import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimelinePanel } from './TimelinePanel'

const renders = vi.hoisted(() => ({ taskBlock: 0 }))

// Count TaskBlock renders without changing what it renders.
vi.mock('./TaskBlock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./TaskBlock')>()
  return {
    TaskBlock: (props: Parameters<typeof actual.TaskBlock>[0]) => {
      renders.taskBlock++
      return actual.TaskBlock(props)
    },
  }
})

describe('NowIndicator isolation', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('moves on the minute tick without re-rendering tasks', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const noon = new Date()
    noon.setHours(12, 0, 0, 0)
    vi.setSystemTime(noon)

    render(<TimelinePanel />)
    const line = screen.getByTestId('now-indicator')
    const xBefore = parseFloat(line.style.top)
    const rowRendersBefore = renders.taskBlock
    expect(rowRendersBefore).toBeGreaterThan(0)

    act(() => {
      vi.advanceTimersByTime(60_000)
    })

    expect(parseFloat(screen.getByTestId('now-indicator').style.top)).toBeGreaterThan(xBefore)
    expect(renders.taskBlock).toBe(rowRendersBefore)
  })
})
