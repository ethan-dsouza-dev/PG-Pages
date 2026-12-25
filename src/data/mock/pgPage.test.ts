import { describe, expect, it } from 'vitest'
import { deadlineTasks, layoutColumn, sheetTasks, visibleHours } from '../../domain/daySheet'
import { DEFAULT_HOURS, getTimelineWindow } from '../../domain/timeline'
import { specialTasks } from '../../domain/specialTasks'
import { createMockPage } from './pgPage'

describe('createMockPage', () => {
  const now = new Date('2026-10-10T17:00:00Z')
  const page = createMockPage(now, 'UTC')

  it('has 5 day goals, 5 month goals, and 1 theme', () => {
    const count = (scope: string) => page.goals.filter((g) => g.scope === scope).length
    expect([count('day'), count('month'), count('theme')]).toEqual([5, 5, 1])
  })

  const scheduled = page.tasks.filter((t) => !t.unscheduled)

  it('has overlapping tasks on the sheet and multi-day ones under Deadlines', () => {
    const leisure = sheetTasks(scheduled, now, 'UTC').filter((t) => t.categoryId === 'leisure')
    const blocks = layoutColumn(leisure, now, DEFAULT_HOURS, 'UTC')
    expect(blocks.map((b) => [b.task.title, b.lane])).toEqual([
      ['Watch Survivor', 0],
      ['Karaoke', 1],
      ["Ethan's Party", 0],
    ])
    expect(deadlineTasks(scheduled, now).map((t) => t.title)).toEqual([
      'F101 Assignment',
      'F101 Assignment',
      'Weekly FS Project',
    ])
  })

  it('auto-extends the default 08:00–22:00 to 07:00 for Pre-reading', () => {
    expect(visibleHours(now, scheduled, 'UTC', DEFAULT_HOURS)).toEqual({ startHour: 7, endHour: 22 })
  })

  it("has All Day and untimed tasks today, including the boards' daily routines", () => {
    const today = getTimelineWindow(now, 'UTC').days[1]
    const { allDay, untimed } = specialTasks(page.tasks, today, 'UTC')
    expect(allDay.map((t) => t.title)).toEqual(["Grandma's birthday"])
    const titles = untimed.map((t) => t.title)
    expect(titles[0]).toBe('Pay rent')
    // 2026-10-10 is a Saturday: "Clean your room" repeats daily on three boards; weekday items don't show.
    expect(titles.filter((t) => t === 'Clean your room')).toHaveLength(3)
    expect(titles).not.toContain('Meet Design Group')
  })

  it('files every task in exactly one folder (TW-OQ-1)', () => {
    const keys = new Set(page.tasks.map((t) => t.seriesId ?? t.id))
    const listed = page.boards.flatMap((b) => {
      const walk = (gs: typeof b.groups): string[] => gs.flatMap((g) => [...g.itemIds, ...walk(g.children ?? [])])
      return walk(b.groups)
    })
    expect(new Set(listed)).toEqual(keys)
    expect(listed).toHaveLength(keys.size)
  })

  it('only references goals that exist', () => {
    const goalIds = new Set(page.goals.map((g) => g.id))
    for (const task of page.tasks) {
      if (task.goalId) expect(goalIds).toContain(task.goalId)
    }
  })
})
