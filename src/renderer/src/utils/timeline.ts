import type { MonitoringAgent } from '../../../shared/agent-types'
import type { TimelineEvent } from '../../../shared/timeline-types'
import { EventStatus } from '../../../shared/enums'
import {
  todayKey,
  isAgentActiveOnDay,
  dayKeyToDate,
  dayLabel as getDayLabel,
  minuteOfDay
} from '../../../shared/date-utils'
import { getOccurrences, occurrenceStatus } from '../../../shared/models/occurrence'

// ── Feed item types ──────────────────────────────────────────────────

export interface FeedDayHeader {
  type: 'day-header'
  dayKey: string
  label: string
  isToday: boolean
}

export interface FeedNowMarker {
  type: 'now-marker'
}

export interface FeedEventItem {
  type: 'event'
  event: TimelineEvent
}

export type FeedItem = FeedDayHeader | FeedNowMarker | FeedEventItem

// ── Occurrence-based event generation ────────────────────────────────

export function eventsForDay(agents: MonitoringAgent[], day: string): TimelineEvent[] {
  const dayStart = dayKeyToDate(day).getTime()
  const dayEnd = dayStart + 86_400_000
  const now = Date.now()

  const events: TimelineEvent[] = []

  for (const agent of agents) {
    if (!isAgentActiveOnDay(agent, day)) continue

    const occurrences = getOccurrences(agent, dayStart, dayEnd)
    const agentHasRun = agent.executionLog.length > 0

    for (const scheduledTime of occurrences) {
      const status = occurrenceStatus(agent, scheduledTime, now)
      const log = agent.executionLog.find((e) => e.scheduledFor === scheduledTime)
      const isNew = !agentHasRun && status === EventStatus.Upcoming

      events.push({
        id: `evt-${agent.id}-${scheduledTime}`,
        agentId: agent.id,
        title: agent.title,
        prompt: agent.prompt,
        scheduledTime,
        dayKey: day,
        status,
        agentStatus: agent.status,
        exitCode: log?.exitCode,
        error: log?.error,
        finishedAt: log?.finishedAt,
        score: log?.score,
        isNew
      })
    }
  }

  return events.sort((a, b) => a.scheduledTime - b.scheduledTime)
}

// ── Feed builder ─────────────────────────────────────────────────────

export function buildFeedItems(agents: MonitoringAgent[], dayKeys: string[]): FeedItem[] {
  const today = todayKey()
  const items: FeedItem[] = []

  for (const day of dayKeys) {
    const events = eventsForDay(agents, day)

    items.push({
      type: 'day-header',
      dayKey: day,
      label: getDayLabel(day),
      isToday: day === today
    })

    if (day === today) {
      const past = events.filter((e) => e.scheduledTime <= Date.now())
      const future = events.filter((e) => e.scheduledTime > Date.now())

      for (const e of past) items.push({ type: 'event', event: e })
      items.push({ type: 'now-marker' })
      for (const e of future) items.push({ type: 'event', event: e })
    } else {
      for (const e of events) items.push({ type: 'event', event: e })
    }
  }

  return items
}

// ── Sidebar types & builder ──────────────────────────────────────────

export interface SidebarDaySeparator {
  type: 'day-separator'
  dayKey: string
  label: string
  isPast: boolean
  isToday: boolean
}

export interface SidebarNowIndicator {
  type: 'now-indicator'
}

export interface SidebarNode {
  type: 'node'
  event: TimelineEvent
  isPast: boolean
}

export type SidebarItem = SidebarDaySeparator | SidebarNowIndicator | SidebarNode

export function buildSidebarItems(agents: MonitoringAgent[], dayKeys: string[]): SidebarItem[] {
  const today = todayKey()
  const nowMin = minuteOfDay(Date.now())
  const items: SidebarItem[] = []

  for (const day of dayKeys) {
    const events = eventsForDay(agents, day)
    const isPast = day < today

    items.push({
      type: 'day-separator',
      dayKey: day,
      label: getDayLabel(day),
      isPast,
      isToday: day === today
    })

    if (day === today) {
      const past = events.filter((e) => minuteOfDay(e.scheduledTime) < nowMin)
      const future = events.filter((e) => minuteOfDay(e.scheduledTime) >= nowMin)

      for (const e of past) items.push({ type: 'node', event: e, isPast: true })
      items.push({ type: 'now-indicator' })
      for (const e of future) items.push({ type: 'node', event: e, isPast: false })
    } else {
      for (const e of events) items.push({ type: 'node', event: e, isPast })
    }
  }

  return items
}

// ── Helpers ──────────────────────────────────────────────────────────

export function formatEventTime(timestamp: number): string {
  return new Date(timestamp)
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    })
    .toLowerCase()
}

export function extractAgentId(eventId: string): string {
  return eventId.replace(/^evt-/, '').replace(/-\d{13,}$/, '')
}

export function extractScheduledFor(eventId: string): number | null {
  const match = eventId.match(/-(\d{13,})$/)
  return match ? parseInt(match[1], 10) : null
}
