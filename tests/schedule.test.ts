import { describe, it, expect } from 'vitest'
import {
  computeScheduledTime,
  todayDateString,
  formatSchedulePreview,
  nudgePrompt
} from '../src/shared/schedule'
import type { ScheduleData } from '../src/shared/schedule'

function at(year: number, month: number, day: number, hour: number, minute: number): Date {
  return new Date(year, month - 1, day, hour, minute, 0, 0)
}

const base: Omit<ScheduleData, 'mode'> = {
  hour: 5,
  minute: 0,
  period: 'PM',
  days: [1, 2, 3, 4, 5],
  date: ''
}

describe('computeScheduledTime - once mode', () => {
  it('picks today when the chosen time is still in the future today', () => {
    const now = at(2026, 3, 15, 14, 0) // Sun 2pm
    const s: ScheduleData = { ...base, mode: 'once', date: todayDateString(now) }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getDate()).toBe(15)
    expect(target.getHours()).toBe(17)
  })

  it('bumps to TOMORROW when today + past time was picked', () => {
    const now = at(2026, 3, 15, 18, 0) // Sun 6pm — user picks 5pm
    const s: ScheduleData = { ...base, mode: 'once', date: todayDateString(now) }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getDate()).toBe(16) // Mon
    expect(target.getHours()).toBe(17)
    expect(target.getMinutes()).toBe(0)
  })

  it('preserves an explicitly-future date', () => {
    const now = at(2026, 3, 15, 14, 0)
    const s: ScheduleData = { ...base, mode: 'once', date: '2026-03-20' }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getDate()).toBe(20)
    expect(target.getHours()).toBe(17)
  })

  it('bumps repeatedly if the picked date AND time are in the past', () => {
    const now = at(2026, 3, 15, 18, 0) // Sun 6pm
    const s: ScheduleData = { ...base, mode: 'once', date: '2026-03-14' } // Sat
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getTime()).toBeGreaterThan(now.getTime())
  })

  it('handles midnight-AM correctly (12 AM = 0)', () => {
    const now = at(2026, 3, 15, 22, 0) // Sun 10pm
    const s: ScheduleData = {
      ...base,
      mode: 'once',
      hour: 12,
      minute: 0,
      period: 'AM',
      date: todayDateString(now)
    }
    const target = new Date(computeScheduledTime(s, now))
    // Past midnight today → tomorrow 12am (= start of day 16)
    expect(target.getHours()).toBe(0)
    expect(target.getDate()).toBe(16)
  })

  it('handles noon (12 PM = 12)', () => {
    const now = at(2026, 3, 15, 10, 0)
    const s: ScheduleData = {
      ...base,
      mode: 'once',
      hour: 12,
      minute: 0,
      period: 'PM',
      date: todayDateString(now)
    }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getHours()).toBe(12)
    expect(target.getDate()).toBe(15)
  })
})

describe('computeScheduledTime - recurring mode', () => {
  it('picks today when today is allowed and the time is still future', () => {
    const now = at(2026, 3, 16, 8, 0) // Mon 8am, target 9am Mon-Fri
    const s: ScheduleData = {
      mode: 'recurring',
      hour: 9,
      minute: 0,
      period: 'AM',
      days: [1, 2, 3, 4, 5],
      date: ''
    }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getDay()).toBe(1) // Mon
    expect(target.getDate()).toBe(16)
    expect(target.getHours()).toBe(9)
  })

  it('skips to next allowed weekday', () => {
    const now = at(2026, 3, 15, 10, 0) // Sun 10am, target Mon-Fri at 9am
    const s: ScheduleData = {
      mode: 'recurring',
      hour: 9,
      minute: 0,
      period: 'AM',
      days: [1, 2, 3, 4, 5],
      date: ''
    }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getDay()).toBe(1) // Mon
    expect(target.getDate()).toBe(16)
  })

  it('jumps to tomorrow when today is allowed but time is past', () => {
    const now = at(2026, 3, 16, 10, 0) // Mon 10am, target Mon-Fri at 9am
    const s: ScheduleData = {
      mode: 'recurring',
      hour: 9,
      minute: 0,
      period: 'AM',
      days: [1, 2, 3, 4, 5],
      date: ''
    }
    const target = new Date(computeScheduledTime(s, now))
    expect(target.getDate()).toBe(17) // Tue
    expect(target.getHours()).toBe(9)
  })
})

describe('nudgePrompt', () => {
  it('appends the structured report contract after the user prompt', () => {
    const result = nudgePrompt('Build a CLI tool')
    expect(result.startsWith('Build a CLI tool')).toBe(true)
    expect(result).toContain('```nous-report')
    expect(result).toMatch(/verdict:\s*DONE/)
  })

  it('includes verdict/score/summary/followups keys in the template', () => {
    const result = nudgePrompt('foo')
    expect(result).toMatch(/verdict:/)
    expect(result).toMatch(/score:/)
    expect(result).toMatch(/summary:/)
    expect(result).toMatch(/changed:/)
    expect(result).toMatch(/followups:/)
  })

  it('preserves trailing whitespace handling', () => {
    expect(nudgePrompt('foo\n\n\n')).toMatch(/^foo\n\n---/)
  })
})

describe('formatSchedulePreview', () => {
  it('renders "Tomorrow at X" for once-mode bumped past time', () => {
    const now = at(2026, 3, 15, 18, 0)
    const s: ScheduleData = { ...base, mode: 'once', date: todayDateString(now) }
    expect(formatSchedulePreview(s, now)).toMatch(/Tomorrow at 5:00\s*PM/i)
  })

  it('renders "Today at X" for once-mode future time today', () => {
    const now = at(2026, 3, 15, 14, 0)
    const s: ScheduleData = { ...base, mode: 'once', date: todayDateString(now) }
    expect(formatSchedulePreview(s, now)).toMatch(/Today at 5:00\s*PM/i)
  })

  it('renders cadence for weekday-recurring', () => {
    const now = at(2026, 3, 15, 14, 0) // Sun
    const s: ScheduleData = {
      mode: 'recurring',
      hour: 9,
      minute: 0,
      period: 'AM',
      days: [1, 2, 3, 4, 5],
      date: ''
    }
    expect(formatSchedulePreview(s, now)).toMatch(/Weekdays/)
    expect(formatSchedulePreview(s, now)).toMatch(/tomorrow/)
  })
})
