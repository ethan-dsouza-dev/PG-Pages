import { describe, expect, it } from 'vitest'
import { specialTasks } from './specialTasks'
import type { Task } from './types'

const DAY = new Date('2026-10-10T17:00:00Z')
const task = (t: Partial<Task> & { id: string }, date = '2026-10-10'): Task => ({
  title: t.id,
  categoryId: 'leisure',
  start: `${date}T00:00:00.000Z`,
  end: new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString(),
  timeZone: 'UTC',
  completed: false,
  ...t,
})
const ids = (list: Task[]) => list.map((t) => t.id)

describe('specialTasks (LP-3.11a)', () => {
  it("splits the day's all-day and untimed tasks from everything off the schedule", () => {
    const result = specialTasks(
      [
        task({ id: 'timed', start: '2026-10-10T09:00:00Z', end: '2026-10-10T10:00:00Z' }),
        task({ id: 'bday', timing: 'all-day' }),
        task({ id: 'call', timing: 'untimed' }),
        task({ id: 'next', timing: 'untimed' }, '2026-10-11'),
        task({ id: 'off', unscheduled: true }, '2026-09-01'),
        task({ id: 'off-all-day', timing: 'all-day', unscheduled: true }),
      ],
      DAY,
      'UTC',
    )
    expect(ids(result.allDay)).toEqual(['bday'])
    expect(ids(result.untimed)).toEqual(['call'])
    expect(ids(result.unscheduled)).toEqual(['off', 'off-all-day'])
  })

  it("lists a repeating task once: the day's occurrence if that is off the schedule, and not at all if already listed", () => {
    const off = (id: string, seriesId: string, date: string) => task({ id, seriesId, timing: 'untimed', unscheduled: true }, date)
    const result = specialTasks(
      [
        off('a1', 'a', '2026-10-09'),
        off('a2', 'a', '2026-10-10'),
        off('a3', 'a', '2026-10-11'),
        off('b1', 'b', '2026-10-09'),
        task({ id: 'b2', seriesId: 'b', timing: 'untimed' }),
      ],
      DAY,
      'UTC',
    )
    expect(ids(result.untimed)).toEqual(['b2'])
    expect(ids(result.unscheduled)).toEqual(['a2'])
  })
})
