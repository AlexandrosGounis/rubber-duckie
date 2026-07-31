import { describe, it, expect } from 'vitest'
import { getOccurrences, nextOccurrence } from '../src/shared/models/occurrence'
import type { MonitoringAgent } from '../src/shared/agent-types'
import { AgentStatus } from '../src/shared/enums'

const DAY = 86_400_000

function makeAgent(overrides: Partial<MonitoringAgent> = {}): MonitoringAgent {
  return {
    id: 'a',
    title: 'T',
    prompt: 'p',
    cwd: '/',
    status: AgentStatus.Active,
    intervalMs: DAY,
    createdAt: 0,
    lastRunAt: null,
    executionLog: [],
    errorCount: 0,
    maxConsecutiveErrors: 5,
    scheduledTime: null,
    startTimestamp: 0,
    finalTimestamp: null,
    skippedOccurrences: [],
    scheduleDays: [0, 1, 2, 3, 4, 5, 6],
    oneShot: false,
    ...overrides
  }
}

describe('getOccurrences', () => {
  it('emits a single occurrence for one-shot tasks', () => {
    const start = new Date(2026, 0, 5, 19, 0, 0).getTime() // Mon Jan 5 2026, 7pm
    const a = makeAgent({ oneShot: true, startTimestamp: start })

    // Window: full week starting that Monday
    const from = new Date(2026, 0, 5).getTime()
    const to = from + 7 * DAY
    expect(getOccurrences(a, from, to)).toEqual([start])

    // Window after the scheduled time → none
    expect(getOccurrences(a, start + DAY, start + 2 * DAY)).toEqual([])
  })

  it('respects scheduleDays for recurring tasks', () => {
    const start = new Date(2026, 0, 5, 9, 0, 0).getTime() // Mon
    const a = makeAgent({
      startTimestamp: start,
      intervalMs: DAY,
      scheduleDays: [1, 3, 5] // Mon, Wed, Fri
    })
    const occurrences = getOccurrences(a, start, start + 7 * DAY)
    const days = occurrences.map((t) => new Date(t).getDay())
    expect(days).toEqual([1, 3, 5])
  })

  it('emits daily occurrences when scheduleDays is all-7', () => {
    const start = new Date(2026, 0, 5, 9, 0, 0).getTime()
    const a = makeAgent({ startTimestamp: start })
    const occurrences = getOccurrences(a, start, start + 7 * DAY)
    expect(occurrences).toHaveLength(7)
  })
})

describe('nextOccurrence', () => {
  it('one-shot in the future returns startTimestamp', () => {
    const future = Date.now() + 60_000
    const a = makeAgent({ oneShot: true, startTimestamp: future })
    expect(nextOccurrence(a, Date.now())).toBe(future)
  })

  it('one-shot in the past returns just after `after` so it fires now', () => {
    const past = Date.now() - 60_000
    const a = makeAgent({ oneShot: true, startTimestamp: past })
    const now = Date.now()
    const next = nextOccurrence(a, now)
    expect(next).not.toBeNull()
    expect(next!).toBeGreaterThan(now)
  })

  it('one-shot returns null after it has run', () => {
    const past = Date.now() - 60_000
    const a = makeAgent({
      oneShot: true,
      startTimestamp: past,
      executionLog: [{ scheduledFor: past, startedAt: past }]
    })
    expect(nextOccurrence(a, Date.now())).toBeNull()
  })

  it('recurring respects scheduleDays', () => {
    const start = new Date(2026, 0, 5, 9, 0, 0).getTime() // Mon
    const a = makeAgent({
      startTimestamp: start,
      intervalMs: DAY,
      scheduleDays: [3] // Wed only
    })
    const next = nextOccurrence(a, start)
    expect(new Date(next!).getDay()).toBe(3)
  })
})
