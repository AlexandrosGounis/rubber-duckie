import type { MonitoringAgent } from '../agent-types'
import { EventStatus } from '../enums'

/**
 * Compute all occurrence timestamps for an agent within [from, to).
 *
 * - One-shot tasks have a single occurrence at startTimestamp.
 * - Recurring tasks fire at startTimestamp + n * intervalMs, optionally
 *   filtered by scheduleDays (days-of-week).
 */
export function getOccurrences(agent: MonitoringAgent, from: number, to: number): number[] {
  const { startTimestamp, intervalMs, finalTimestamp, oneShot, scheduleDays } = agent

  if (oneShot) {
    if (startTimestamp >= from && startTimestamp < to) return [startTimestamp]
    return []
  }

  if (intervalMs <= 0) return []

  const results: number[] = []
  const firstN = Math.max(0, Math.ceil((from - startTimestamp) / intervalMs))

  for (let n = firstN; ; n++) {
    const t = startTimestamp + n * intervalMs
    if (t >= to) break
    if (finalTimestamp !== null && t > finalTimestamp) break
    if (t >= from && matchesScheduleDays(t, scheduleDays)) results.push(t)
  }

  return results
}

/**
 * Find the next occurrence strictly after `after`, skipping skipped ones.
 *
 * - One-shot tasks fire once at startTimestamp. If startTimestamp is already
 *   in the past and the task has never run, return `after + 1` so the
 *   scheduler fires it immediately. Once executed (or skipped), return null.
 * - Recurring tasks look ahead up to MAX_LOOKAHEAD ticks for a day-of-week
 *   match. Daily intervals: 30 ticks = 30 days, plenty.
 */
export function nextOccurrence(agent: MonitoringAgent, after: number): number | null {
  const { startTimestamp, intervalMs, finalTimestamp, skippedOccurrences, oneShot, scheduleDays } =
    agent

  if (oneShot) {
    if (agent.executionLog.length > 0) return null
    if (skippedOccurrences.includes(startTimestamp)) return null
    return Math.max(startTimestamp, after + 1)
  }

  if (intervalMs <= 0) return null

  const firstN = Math.max(0, Math.ceil((after - startTimestamp + 1) / intervalMs))
  const MAX_LOOKAHEAD = 30

  for (let n = firstN; n < firstN + MAX_LOOKAHEAD; n++) {
    const t = startTimestamp + n * intervalMs
    if (finalTimestamp !== null && t > finalTimestamp) return null
    if (t <= after) continue
    if (skippedOccurrences.includes(t)) continue
    if (!matchesScheduleDays(t, scheduleDays)) continue
    return t
  }
  return null
}

function matchesScheduleDays(t: number, scheduleDays: number[] | undefined): boolean {
  if (!scheduleDays || scheduleDays.length === 0) return true
  return scheduleDays.includes(new Date(t).getDay())
}

/**
 * Derive the status of a specific occurrence.
 *
 * - Completed: a log entry exists and finished (finishedAt or error set)
 * - Running:   a log entry exists but hasn't finished yet, OR no entry exists
 *              but the scheduled time is in the past (orphan / app was closed)
 * - Skipped:   in skippedOccurrences
 * - Upcoming:  future, no log
 */
export function occurrenceStatus(
  agent: MonitoringAgent,
  scheduledFor: number,
  now: number
): EventStatus {
  if (agent.skippedOccurrences.includes(scheduledFor)) {
    return EventStatus.Skipped
  }

  const logEntry = agent.executionLog.find((e) => e.scheduledFor === scheduledFor)
  if (logEntry) {
    if (logEntry.finishedAt != null || logEntry.error) return EventStatus.Completed
    return EventStatus.Running
  }

  if (scheduledFor <= now) return EventStatus.Running
  return EventStatus.Upcoming
}

export function pruneSkippedOccurrences(skipped: number[], now: number): number[] {
  return skipped.filter((t) => t > now)
}
