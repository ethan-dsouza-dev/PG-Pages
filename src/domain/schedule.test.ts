import { describe, expect, it } from 'vitest'
import { createMockPage } from '../data/mock/pgPage'
import { folderOfKey, taskKey } from './boardTasks'
import { placeOnSheet, returnToFolder, unsortDay } from './schedule'
import { sheetTasks } from './daySheet'

// A Saturday, so weekday repeats have nothing on it.
const NOW = new Date('2026-10-10T17:00:00Z')
const TOMORROW = new Date('2026-10-11T00:00:00Z')
const page = createMockPage(NOW, 'UTC')
let n = 0
const ctx = { now: NOW, newId: () => `new-${++n}` }
const get = (p: typeof page, id: string) => p.tasks.find((t) => t.id === id)!

describe('placeOnSheet (LP-6.13)', () => {
  it('moves a block to a new time, keeping its length', () => {
    const next = placeOnSheet(page, { key: 'karaoke', taskId: 'karaoke' }, { day: TOMORROW, hour: 9.25, categoryId: 'leisure' }, ctx)
    expect(get(next, 'karaoke')).toMatchObject({ start: '2026-10-11T09:15:00.000Z', end: '2026-10-11T11:15:00.000Z' })
    expect(next.tasks).toHaveLength(page.tasks.length)
    expect(next.boards).toBe(page.boards)
  })

  it('gives an untimed task on that day an hour', () => {
    const next = placeOnSheet(page, { key: 'pay-rent' }, { day: NOW, hour: 14, categoryId: 'productivity' }, ctx)
    const rent = get(next, 'pay-rent')
    expect(rent).toMatchObject({ start: '2026-10-10T14:00:00.000Z', end: '2026-10-10T15:00:00.000Z' })
    expect(rent).not.toHaveProperty('timing')
  })

  it('puts a task that was off the schedule back on it', () => {
    const next = placeOnSheet(page, { key: 'prod-low-more-1' }, { day: NOW, hour: 10, categoryId: 'productivity' }, ctx)
    expect(get(page, 'prod-low-more-1').unscheduled).toBe(true)
    expect(get(next, 'prod-low-more-1')).not.toHaveProperty('unscheduled')
    expect(sheetTasks(next.tasks, NOW, 'UTC').map((t) => t.id)).toContain('prod-low-more-1')
  })

  it('schedules only that day of a repeating task, adding an occurrence when it has none', () => {
    const key = 'prod-low-clean'
    const today = page.tasks.find((t) => taskKey(t) === key && t.start.startsWith('2026-10-10'))!
    const daily = placeOnSheet(page, { key }, { day: NOW, hour: 10, categoryId: 'productivity' }, ctx)
    expect(daily.tasks.filter((t, i) => t !== page.tasks[i]).map((t) => t.id)).toEqual([today.id])

    const weekday = placeOnSheet(page, { key: 'prod-low-meet-design' }, { day: NOW, hour: 10, categoryId: 'productivity' }, ctx)
    expect(weekday.tasks).toHaveLength(page.tasks.length + 1)
    const added = weekday.tasks.at(-1)!
    expect(added).toMatchObject({ seriesId: 'prod-low-meet-design', start: '2026-10-10T10:00:00.000Z', completed: false })
    expect(added).not.toHaveProperty('timing')
  })

  it("files the task under the column's category", () => {
    const next = placeOnSheet(page, { key: 'karaoke', taskId: 'karaoke' }, { day: NOW, hour: 9, categoryId: 'self-care' }, ctx)
    expect(get(next, 'karaoke').categoryId).toBe('self-care')
    expect(folderOfKey(next.boards, 'karaoke')).toMatchObject({ categoryId: 'self-care', path: ['Unsorted'] })
  })

  it('moves phases with the task', () => {
    const next = placeOnSheet(page, { key: 'f101-assignment-2' }, { day: TOMORROW, hour: 9, categoryId: 'productivity' }, ctx)
    const moved = get(next, 'f101-assignment-2')
    expect(moved.phases?.[0]).toMatchObject({ id: 'f101b-research', start: moved.start })
  })

  it('ignores unknown tasks', () => {
    expect(placeOnSheet(page, { key: 'nope' }, { day: NOW, hour: 9, categoryId: 'leisure' }, ctx)).toBe(page)
  })
})

describe('returnToFolder (LP-6.13)', () => {
  it('takes the block off the schedule and files it in the folder', () => {
    const next = returnToFolder(page, 'karaoke', 'g-low-day')
    expect(get(next, 'karaoke')).toMatchObject({ unscheduled: true, categoryId: 'productivity' })
    expect(folderOfKey(next.boards, 'karaoke')?.id).toBe('g-low-day')
  })

  it('leaves the other occurrences scheduled', () => {
    const folder = folderOfKey(page.boards, 'make-the-bed')!.id
    const next = returnToFolder(page, 'make-bed-1', folder)
    expect(get(next, 'make-bed-1').unscheduled).toBe(true)
    expect(get(next, 'make-bed-2')).toBe(get(page, 'make-bed-2'))
    expect(next.boards).toBe(page.boards)
  })
})

describe('unsortDay (LP-5.4)', () => {
  it("empties that day's sheet and nothing else", () => {
    const next = unsortDay(page, NOW)
    const scheduled = next.tasks.filter((t) => !t.unscheduled)
    expect(sheetTasks(scheduled, NOW, 'UTC')).toEqual([])
    for (const id of ['f101-assignment', 'pay-rent', 'make-bed-2']) expect(get(next, id)).toBe(get(page, id))
    expect(next.boards).toBe(page.boards)
    expect(unsortDay(next, NOW)).toBe(next)
  })
})
