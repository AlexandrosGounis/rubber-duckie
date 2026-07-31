import type { TimelineEvent } from '../../../../shared/timeline-types'
import { minuteOfDay } from '../../../../shared/date-utils'

const NODE_H = 52
const MIN_SPACE = 6
const PAD_TOP = 32
const PAD_BOTTOM = 30
const SECTION_HEIGHT = 700
const DAY_MINUTES = 1440

export interface DayLayout {
  positions: Map<string, number>
  totalHeight: number
  nowOffset: number
}

export function computeDayLayout(events: TimelineEvent[], isToday: boolean): DayLayout {
  const nowMin = isToday ? minuteOfDay(Date.now()) : -1

  const sorted = [...events].sort(
    (a, b) => minuteOfDay(a.scheduledTime) - minuteOfDay(b.scheduledTime)
  )

  type Anchor = { min: number; kind: 'event' | 'now'; id?: string }
  const anchors: Anchor[] = sorted.map((e) => ({
    min: minuteOfDay(e.scheduledTime),
    kind: 'event' as const,
    id: e.id
  }))

  if (isToday) {
    let nowIdx = anchors.findIndex((a) => a.min >= nowMin)
    if (nowIdx === -1) nowIdx = anchors.length
    anchors.splice(nowIdx, 0, { min: nowMin, kind: 'now' })
  }

  const gapMinutes: number[] = []
  let prev = 0
  for (const a of anchors) {
    gapMinutes.push(Math.max(0, a.min - prev))
    prev = a.min
  }
  gapMinutes.push(Math.max(0, DAY_MINUTES - prev))

  const totalGapMin = gapMinutes.reduce((s, g) => s + g, 0)
  const availableForGaps = SECTION_HEIGHT - PAD_TOP - PAD_BOTTOM - sorted.length * NODE_H

  let gapPixels: number[]
  if (availableForGaps > 0 && totalGapMin > 0) {
    const pxPerMin = availableForGaps / totalGapMin
    gapPixels = gapMinutes.map((g) => Math.max(MIN_SPACE, g * pxPerMin))
  } else {
    gapPixels = gapMinutes.map(() => MIN_SPACE)
  }

  let y = PAD_TOP
  const positions = new Map<string, number>()
  let nowOffset = -1

  for (let i = 0; i < anchors.length; i++) {
    y += gapPixels[i]
    if (anchors[i].kind === 'now') {
      nowOffset = y
    } else {
      positions.set(anchors[i].id!, y)
      y += NODE_H
    }
  }

  y += gapPixels[gapPixels.length - 1]
  const totalHeight = Math.max(y + PAD_BOTTOM, SECTION_HEIGHT)

  return { positions, totalHeight, nowOffset }
}
