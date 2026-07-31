import { describe, it, expect, vi } from 'vitest'
import { eventsForDay } from '../src/renderer/src/utils/timeline'
import { todayKey, dayKey, addDays } from '../src/shared/date-utils'
import type { MonitoringAgent } from '../src/shared/agent-types'
import { AgentStatus } from '../src/shared/enums'

function makeOnceAgent(
  startTimestamp: number,
  overrides: Partial<MonitoringAgent> = {}
): MonitoringAgent {
  return {
    id: 'a',
    title: 'T',
    prompt: 'p',
    cwd: '/',
    status: AgentStatus.Active,
    intervalMs: 86_400_000,
    createdAt: 0,
    lastRunAt: null,
    executionLog: [],
    errorCount: 0,
    maxConsecutiveErrors: 5,
    scheduledTime: null,
    startTimestamp,
    finalTimestamp: null,
    skippedOccurrences: [],
    scheduleDays: [],
    oneShot: true,
    ...overrides
  }
}

describe('eventsForDay - once-task visibility', () => {
  it('shows on TODAY when startTimestamp is today (future hour)', () => {
    const now = new Date(2026, 2, 15, 14, 0)
    vi.useFakeTimers().setSystemTime(now)
    const start = new Date(2026, 2, 15, 19, 0).getTime() // today 7pm
    const agent = makeOnceAgent(start)
    const today = dayKey(now.getTime())
    expect(eventsForDay([agent], today).map((e) => e.scheduledTime)).toEqual([start])
    vi.useRealTimers()
  })

  it('shows on TODAY when startTimestamp is today but in the past hour', () => {
    const now = new Date(2026, 2, 15, 18, 0)
    vi.useFakeTimers().setSystemTime(now)
    const start = new Date(2026, 2, 15, 17, 0).getTime() // today 5pm (past)
    const agent = makeOnceAgent(start)
    const today = dayKey(now.getTime())
    const events = eventsForDay([agent], today)
    expect(events.map((e) => e.scheduledTime)).toEqual([start])
    vi.useRealTimers()
  })

  it('stays on TODAY after the run logs a finish (completed once-task)', () => {
    const now = new Date(2026, 2, 15, 18, 0)
    vi.useFakeTimers().setSystemTime(now)
    const start = new Date(2026, 2, 15, 17, 0).getTime()
    const agent = makeOnceAgent(start, {
      finalTimestamp: start,
      status: AgentStatus.Completed,
      executionLog: [
        { scheduledFor: start, startedAt: start, finishedAt: start + 60_000, exitCode: 0 }
      ]
    })
    const today = dayKey(now.getTime())
    expect(eventsForDay([agent], today).map((e) => e.scheduledTime)).toEqual([start])
    vi.useRealTimers()
  })

  it('does NOT bleed into TOMORROW for a completed once-task', () => {
    const now = new Date(2026, 2, 15, 18, 0)
    vi.useFakeTimers().setSystemTime(now)
    const start = new Date(2026, 2, 15, 17, 0).getTime()
    const agent = makeOnceAgent(start, {
      finalTimestamp: start,
      status: AgentStatus.Completed,
      executionLog: [
        { scheduledFor: start, startedAt: start, finishedAt: start + 60_000, exitCode: 0 }
      ]
    })
    const tomorrow = addDays(todayKey(), 1)
    expect(eventsForDay([agent], tomorrow)).toEqual([])
    vi.useRealTimers()
  })

  it('does NOT bleed into TOMORROW even for an active (not-yet-run) once-task', () => {
    const now = new Date(2026, 2, 15, 14, 0)
    vi.useFakeTimers().setSystemTime(now)
    const start = new Date(2026, 2, 15, 19, 0).getTime()
    const agent = makeOnceAgent(start)
    const tomorrow = addDays(todayKey(), 1)
    expect(eventsForDay([agent], tomorrow)).toEqual([])
    vi.useRealTimers()
  })

  it('shows on the chosen FUTURE day, not on TODAY', () => {
    const now = new Date(2026, 2, 15, 14, 0)
    vi.useFakeTimers().setSystemTime(now)
    const start = new Date(2026, 2, 17, 9, 0).getTime() // Tue 9am
    const agent = makeOnceAgent(start)
    expect(eventsForDay([agent], todayKey())).toEqual([])
    expect(eventsForDay([agent], addDays(todayKey(), 2)).map((e) => e.scheduledTime)).toEqual([
      start
    ])
    vi.useRealTimers()
  })
})
