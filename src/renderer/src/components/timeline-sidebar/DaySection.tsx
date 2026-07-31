import { useMemo } from 'react'
import type { TimelineEvent } from '../../../../shared/timeline-types'
import { minuteOfDay, dayLabel } from '../../../../shared/date-utils'
import { useClockStore } from '../../stores/clock'
import { TimelineNode } from './TimelineNode'
import { computeDayLayout } from './day-layout'

function NowGradient({ top, height }: { top: number; height: number }): React.JSX.Element {
  const time = useClockStore((s) => s.time)
  return (
    <div className="tl-now-gradient" style={{ top, height }}>
      <span className="tl-now-time">{time}</span>
    </div>
  )
}

interface DaySectionProps {
  dayKey: string
  events: TimelineEvent[]
  isToday: boolean
  isPast: boolean
  selectedEventId: string | null
  onSelectEvent: (id: string) => void
  nowRef?: React.RefObject<HTMLDivElement | null>
}

export function DaySection({
  dayKey: day,
  events,
  isToday,
  isPast,
  selectedEventId,
  onSelectEvent,
  nowRef
}: DaySectionProps): React.JSX.Element {
  const { positions, totalHeight, nowOffset } = useMemo(
    () => computeDayLayout(events, isToday),
    [events, isToday]
  )

  const nowMin = isToday ? minuteOfDay(Date.now()) : -1
  const lineEnd = isToday && nowOffset >= 0 ? nowOffset : isPast ? totalHeight : 0

  return (
    <div className="tl-day-section" style={{ height: totalHeight }}>
      <div className="tl-day-section-label">
        <span className={`tl-day-label ${isToday ? 'today' : ''}`}>{dayLabel(day)}</span>
      </div>

      {lineEnd > 0 && <div className="tl-line-past" style={{ top: 0, height: lineEnd }} />}

      {isToday && nowOffset >= 0 && (
        <NowGradient top={Math.max(0, nowOffset - 100)} height={Math.min(100, nowOffset)} />
      )}

      {(isToday || !isPast) && (
        <div
          className="tl-line-future"
          style={{
            top: isToday && nowOffset >= 0 ? nowOffset : 0,
            height: totalHeight - (isToday && nowOffset >= 0 ? nowOffset : 0)
          }}
        />
      )}

      {isToday && nowOffset >= 0 && (
        <div
          ref={nowRef}
          style={{ position: 'absolute', top: nowOffset, left: 0, width: 0, height: 0 }}
        />
      )}

      {events.map((event) => {
        const top = positions.get(event.id) ?? 0
        const eventIsPast = isPast || (isToday && minuteOfDay(event.scheduledTime) < nowMin)
        return (
          <TimelineNode
            key={event.id}
            event={event}
            isPast={eventIsPast}
            isSelected={selectedEventId === event.id}
            onSelect={() => onSelectEvent(event.id)}
            style={{ position: 'absolute', top, left: 0, right: 12 }}
          />
        )
      })}
    </div>
  )
}
