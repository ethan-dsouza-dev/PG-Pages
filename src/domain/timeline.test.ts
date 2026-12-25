import { describe, expect, it } from 'vitest'
import {
  dayFrom,
  DEFAULT_HOURS,
  getDayBounds,
  getDayHours,
  getTimelineWindow,
  getUntimedTasksForDay,
  hourOnDay,
  hoursIntoDay,
  overlaps,
} from './timeline'
import type { Task } from './types'

const UTC_NOW = new Date('2026-10-10T17:00:00Z')

function task(overrides: Partial<Task> & Pick<Task, 'id'>): Task {
  return {
    title: overrides.id,
    categoryId: 'productivity',
    start: '2026-10-10T09:00:00Z',
    end: '2026-10-10T10:00:00Z',
    timeZone: 'UTC',
    completed: false,
    ...overrides,
  }
}

describe('getTimelineWindow', () => {
  it('spans yesterday 00:00 to tomorrow 24:00', () => {
    const w = getTimelineWindow(UTC_NOW, 'UTC')
    expect(w.start.toISOString()).toBe('2026-10-09T00:00:00.000Z')
    expect(w.end.toISOString()).toBe('2026-10-12T00:00:00.000Z')
    expect(w.days.map((d) => d.toISOString())).toEqual([
      '2026-10-09T00:00:00.000Z',
      '2026-10-10T00:00:00.000Z',
      '2026-10-11T00:00:00.000Z',
    ])
  })

  it('uses the page time zone for day boundaries', () => {
    // 02:00 UTC on Oct 10 is still Oct 9 in New York.
    const w = getTimelineWindow(new Date('2026-10-10T02:00:00Z'), 'America/New_York')
    expect(w.days[1].toISOString()).toBe('2026-10-09T04:00:00.000Z')
  })

  it('handles a DST transition day (23h) in the page time zone', () => {
    // US DST starts 2026-03-08 at 02:00 local.
    const w = getTimelineWindow(new Date('2026-03-08T16:00:00Z'), 'America/New_York')
    const [, today, tomorrow] = w.days
    expect(today.toISOString()).toBe('2026-03-08T05:00:00.000Z')
    expect(tomorrow.toISOString()).toBe('2026-03-09T04:00:00.000Z')
    expect(tomorrow.getTime() - today.getTime()).toBe(23 * 3600_000)
  })
})

describe('hourOnDay', () => {
  it('returns wall-clock hours in the page zone, with 24 as the next midnight', () => {
    const day = new Date('2026-10-10T17:00:00Z')
    expect(hourOnDay(day, 8, 'UTC').toISOString()).toBe('2026-10-10T08:00:00.000Z')
    expect(hourOnDay(day, 24, 'UTC').toISOString()).toBe('2026-10-11T00:00:00.000Z')
    expect(hourOnDay(day, 8, 'America/New_York').toISOString()).toBe('2026-10-10T12:00:00.000Z')
  })

  it('keeps wall-clock hours on DST days', () => {
    // 2026-03-08: 02:00 → 03:00 in New York (EST -5 before, EDT -4 after).
    const day = new Date('2026-03-08T16:00:00Z')
    expect(hourOnDay(day, 0, 'America/New_York').toISOString()).toBe('2026-03-08T05:00:00.000Z')
    expect(hourOnDay(day, 8, 'America/New_York').toISOString()).toBe('2026-03-08T12:00:00.000Z')
    expect(hourOnDay(day, 22, 'America/New_York').toISOString()).toBe('2026-03-09T02:00:00.000Z')
    expect(hourOnDay(day, 24, 'America/New_York').toISOString()).toBe('2026-03-09T04:00:00.000Z')
  })
})

describe('hoursIntoDay', () => {
  it('gives wall-clock hours, clamped to the day', () => {
    expect(hoursIntoDay(new Date('2026-10-10T09:15:00Z'), UTC_NOW, 'UTC')).toBe(9.25)
    expect(hoursIntoDay(new Date('2026-10-09T20:00:00Z'), UTC_NOW, 'UTC')).toBe(0)
    expect(hoursIntoDay(new Date('2026-10-11T00:00:00Z'), UTC_NOW, 'UTC')).toBe(24)
  })

  it('round-trips with hourOnDay on a DST day', () => {
    const day = new Date('2026-03-08T16:00:00Z')
    const time = hourOnDay(day, 10.75, 'America/New_York')
    expect(time.toISOString()).toBe('2026-03-08T14:45:00.000Z')
    expect(hoursIntoDay(time, day, 'America/New_York')).toBe(10.75)
  })
})

describe('dayFrom', () => {
  it('counts calendar days in the page zone, across DST', () => {
    const now = new Date('2026-03-07T17:00:00Z')
    expect(dayFrom(now, 0, 'America/New_York').toISOString()).toBe('2026-03-07T05:00:00.000Z')
    expect(dayFrom(now, 2, 'America/New_York').toISOString()).toBe('2026-03-09T04:00:00.000Z')
  })
})

describe('getDayHours', () => {
  const day = UTC_NOW

  it('defaults to 08:00–22:00', () => {
    expect(getDayHours(day, [task({ id: 'a' })], 'UTC')).toEqual(DEFAULT_HOURS)
    expect(getDayHours(day, [], 'UTC')).toEqual({ startHour: 8, endHour: 22 })
  })

  it('extends earlier for a task starting before 08:00, rounded down to the hour', () => {
    const t = task({ id: 'early', start: '2026-10-10T06:30:00Z', end: '2026-10-10T09:00:00Z' })
    expect(getDayHours(day, [t], 'UTC')).toEqual({ startHour: 6, endHour: 22 })
  })

  it('extends later for a task ending after 22:00, rounded up to the hour', () => {
    const t = task({ id: 'late', start: '2026-10-10T20:00:00Z', end: '2026-10-10T22:15:00Z' })
    expect(getDayHours(day, [t], 'UTC')).toEqual({ startHour: 8, endHour: 23 })
  })

  it('treats ending at the next midnight as 24:00', () => {
    const t = task({ id: 'midnight', start: '2026-10-10T21:00:00Z', end: '2026-10-11T00:00:00Z' })
    expect(getDayHours(day, [t], 'UTC')).toEqual({ startHour: 8, endHour: 24 })
    // ...and it does not touch the next day.
    expect(getDayHours(new Date('2026-10-11T12:00:00Z'), [t], 'UTC')).toEqual(DEFAULT_HOURS)
  })

  it('keeps the hour after a late start and before an early end visible', () => {
    const overnight = task({ id: 'sleep', start: '2026-10-10T22:00:00Z', end: '2026-10-11T07:00:00Z' })
    expect(getDayHours(day, [overnight], 'UTC')).toEqual({ startHour: 8, endHour: 23 })
    expect(getDayHours(new Date('2026-10-11T12:00:00Z'), [overnight], 'UTC')).toEqual({
      startHour: 6,
      endHour: 22,
    })
  })

  it('ignores tasks that only pass through the day, and untimed tasks', () => {
    const multiDay = task({ id: 'long', start: '2026-10-08T01:00:00Z', end: '2026-10-12T23:00:00Z' })
    const allDay = task({
      id: 'holiday',
      timing: 'all-day',
      start: '2026-10-10T00:00:00Z',
      end: '2026-10-11T00:00:00Z',
    })
    expect(getDayHours(day, [multiDay, allDay], 'UTC')).toEqual(DEFAULT_HOURS)
  })

  it('uses the page zone wall clock', () => {
    // 11:00 UTC is 07:00 in New York.
    const t = task({ id: 'ny', start: '2026-10-10T11:00:00Z', end: '2026-10-10T14:00:00Z' })
    expect(getDayHours(day, [t], 'America/New_York')).toEqual({ startHour: 7, endHour: 22 })
  })
})

describe('getUntimedTasksForDay', () => {
  it('returns only All Day and untimed tasks on that day', () => {
    const tasks = [
      task({ id: 'timed' }),
      task({ id: 'bday', timing: 'all-day', start: '2026-10-10T00:00:00Z', end: '2026-10-11T00:00:00Z' }),
      task({ id: 'call', timing: 'untimed', start: '2026-10-10T00:00:00Z', end: '2026-10-11T00:00:00Z' }),
      task({ id: 'next', timing: 'untimed', start: '2026-10-11T00:00:00Z', end: '2026-10-12T00:00:00Z' }),
    ]
    expect(getUntimedTasksForDay(tasks, UTC_NOW, 'UTC').map((t) => t.id)).toEqual(['bday', 'call'])
  })
})

describe('getDayBounds and overlaps', () => {
  it('detects overlap with a day', () => {
    const today = getDayBounds(UTC_NOW, 'UTC')
    expect(overlaps(task({ id: 'in' }), today)).toBe(true)
    expect(
      overlaps(task({ id: 'prev', start: '2026-10-09T20:00:00Z', end: '2026-10-10T00:00:00Z' }), today),
    ).toBe(false)
    expect(
      overlaps(task({ id: 'span', start: '2026-10-09T20:00:00Z', end: '2026-10-10T00:30:00Z' }), today),
    ).toBe(true)
  })
})
