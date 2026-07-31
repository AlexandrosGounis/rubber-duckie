import type { MonitoringAgent } from '../../../../shared/agent-types'
import { eventsForDay } from '../../utils/timeline'
import { DaySection } from './DaySection'
import { useTimelineScroll } from './useTimelineScroll'
import './timeline-sidebar.css'

interface TimelineSidebarProps {
  agents: MonitoringAgent[]
  selectedEventId: string | null
  onSelectEvent: (id: string) => void
  onJumpToNow?: () => void
  onTakeControl?: () => void
  jumpToNowRef?: React.MutableRefObject<(() => void) | null>
}

export function TimelineSidebar({
  agents,
  selectedEventId,
  onSelectEvent,
  onJumpToNow,
  onTakeControl,
  jumpToNowRef
}: TimelineSidebarProps): React.JSX.Element {
  const { trackRef, nowRef, dayKeys, today, scrollToNow } = useTimelineScroll(jumpToNowRef)

  return (
    <div className="tl-sidebar">
      <div className="drag-sidebar-inner" />
      {onTakeControl && (
        <button
          className="tl-take-control"
          onClick={onTakeControl}
          title="Let Claude drive your mouse & keyboard"
        >
          <span className="tl-tc-orb" />
          <span>Take control</span>
        </button>
      )}
      <div className="tl-header-buttons">
        <button
          className="tl-jump-now-text"
          onClick={() => {
            scrollToNow()
            onJumpToNow?.()
          }}
          title="Jump to now"
        >
          <span>JUMP TO NOW</span>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M3 4.5L6 7.5L9 4.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div className="tl-track" ref={trackRef}>
        {dayKeys.map((day) => (
          <DaySection
            key={day}
            dayKey={day}
            events={eventsForDay(agents, day)}
            isToday={day === today}
            isPast={day < today}
            selectedEventId={selectedEventId}
            onSelectEvent={onSelectEvent}
            nowRef={day === today ? nowRef : undefined}
          />
        ))}
      </div>
    </div>
  )
}
