import { describe, expect, it } from 'vitest'
import { changeHours, deadlineTasks, isDeadline, layoutColumn, nextDue, progressAt, sheetTasks, visibleHours } from './daySheet'
import { DEFAULT_HOURS, FULL_DAY_HOURS } from './timeline'
import type { Task } from './types'

const DAY = new Date('2026-10-10T17:00:00Z')

function task(id: string, start: string, end: string, more: Partial<Task> = {}): Task {
  return { id, title: id, categoryId: 'leisure', start, end, timeZone: 'UTC', completed: false, ...more }
}
/** A task on Oct 10 between two "HH:mm" times. */
const at = (id: string, from: string, to: string) => task(id, `2026-10-10T${from}:00Z`, `2026-10-10T${to}:00Z`)

const party = task('party', '2026-10-10T20:00:00Z', '2026-10-11T01:00:00Z')
const essay = task('essay', '2026-10-08T09:00:00Z', '2026-10-13T17:00:00Z')

describe('what the sheet draws', () => {
  it('keeps tasks that run past midnight and moves longer ones to Deadlines', () => {
    const allDay = task('trip', '2026-10-10T00:00:00Z', '2026-10-11T00:00:00Z', { timing: 'all-day' })
    const tasks = [party, essay, allDay, at('lunch', '12:00', '13:00')]
    expect(sheetTasks(tasks, DAY, 'UTC').map((t) => t.id)).toEqual(['party', 'lunch'])
    expect(sheetTasks(tasks, new Date('2026-10-11T12:00:00Z'), 'UTC').map((t) => t.id)).toEqual(['party'])
    expect(isDeadline(essay)).toBe(true)
    // Exactly a day long still fits the sheet.
    expect(isDeadline(task('day', '2026-10-10T09:00:00Z', '2026-10-11T09:00:00Z'))).toBe(false)
  })
})

describe('layoutColumn', () => {
  const layout = (tasks: Task[], hours = DEFAULT_HOURS) =>
    layoutColumn(tasks, DAY, hours, 'UTC').map((b) => [b.task.id, b.lane, b.laneCount])

  it('gives a task on its own the first of two lanes', () => {
    expect(layout([at('a', '09:00', '10:00')])).toEqual([['a', 0, 2]])
  })

  it('puts an overlapping task beside, and reuses a lane once it is free', () => {
    expect(layout([at('a', '18:00', '19:30'), at('b', '19:00', '21:00'), at('c', '20:00', '21:00')])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 2],
    ])
  })

  it('adds a lane only for the group that needs it', () => {
    expect(
      layout([at('a', '09:00', '12:00'), at('b', '09:00', '11:00'), at('c', '10:00', '11:00'), at('d', '12:00', '13:00')]),
    ).toEqual([
      ['a', 0, 3],
      ['b', 1, 3],
      ['c', 2, 3],
      ['d', 0, 2],
    ])
  })

  it('clips to the visible hours and marks tasks that continue on another day', () => {
    const [block] = layoutColumn([party], DAY, DEFAULT_HOURS, 'UTC')
    expect(block).toMatchObject({ startHour: 20, endHour: 22, startsBefore: false, endsAfter: true })
    const [tail] = layoutColumn([party], new Date('2026-10-11T12:00:00Z'), FULL_DAY_HOURS, 'UTC')
    expect(tail).toMatchObject({ startHour: 0, endHour: 1, startsBefore: true, endsAfter: false })
  })

  it('gives very short tasks room, so neighbors do not cover them', () => {
    expect(layout([at('a', '09:00', '09:05'), at('b', '09:10', '10:00')])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ])
  })
})

describe('changeHours (LP-3.7)', () => {
  const change = (c: Parameters<typeof changeHours>[0], hours = DEFAULT_HOURS, tasks: Task[] = []) =>
    changeHours(c, hours, DAY, tasks, 'UTC')

  it('moves one hour at a time at either end', () => {
    expect(change('extend-start')).toEqual({ startHour: 7, endHour: 22 })
    expect(change('shrink-start')).toEqual({ startHour: 9, endHour: 22 })
    expect(change('extend-end')).toEqual({ startHour: 8, endHour: 23 })
    expect(change('shrink-end')).toEqual({ startHour: 8, endHour: 21 })
  })

  it('stops at midnight and at one hour', () => {
    expect(change('extend-start', FULL_DAY_HOURS)).toBeNull()
    expect(change('extend-end', FULL_DAY_HOURS)).toBeNull()
    expect(change('shrink-end', { startHour: 9, endHour: 10 })).toBeNull()
  })

  it('will not hide an hour a task needs, and extends past it', () => {
    const early = [at('run', '06:30', '07:30')]
    expect(visibleHours(DAY, early, 'UTC', DEFAULT_HOURS).startHour).toBe(6)
    expect(change('shrink-start', DEFAULT_HOURS, early)).toBeNull()
    expect(change('extend-start', DEFAULT_HOURS, early)).toEqual({ startHour: 5, endHour: 22 })
  })
})

describe('deadlines', () => {
  it('lists running and future ones, soonest first', () => {
    const past = task('past', '2026-10-01T00:00:00Z', '2026-10-05T00:00:00Z')
    const soon = task('soon', '2026-10-09T00:00:00Z', '2026-10-12T00:00:00Z')
    expect(deadlineTasks([essay, past, soon, party], DAY).map((t) => t.id)).toEqual(['soon', 'essay'])
  })

  it('finds the next due date among phases and milestones, else the end', () => {
    const phased: Task = {
      ...essay,
      phases: [
        { id: 'p1', title: 'Research', start: essay.start, end: '2026-10-09T12:00:00Z' },
        { id: 'p2', title: 'Draft', start: '2026-10-09T12:00:00Z', end: '2026-10-12T12:00:00Z' },
      ],
      milestones: [{ id: 'm', label: 'Outline', at: '2026-10-11T12:00:00Z' }],
    }
    expect(nextDue(phased, DAY).toISOString()).toBe('2026-10-11T12:00:00.000Z')
    expect(nextDue(essay, DAY).toISOString()).toBe('2026-10-13T17:00:00.000Z')
  })

  it('measures progress only while the task is running', () => {
    const t = task('t', '2026-10-10T00:00:00Z', '2026-10-14T00:00:00Z')
    expect(progressAt(t, new Date('2026-10-11T00:00:00Z'))).toBe(0.25)
    expect(progressAt(t, new Date('2026-10-15T00:00:00Z'))).toBeNull()
  })
})
