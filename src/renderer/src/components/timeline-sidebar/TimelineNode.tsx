import type { CSSProperties } from 'react'
import type { TimelineEvent } from '../../../../shared/timeline-types'
import { EventStatus } from '../../../../shared/enums'
import { EventIcon } from '../shared/EventIcon'
import { formatEventTime } from '../../utils/timeline'

interface TimelineNodeProps {
  event: TimelineEvent
  isPast: boolean
  isSelected: boolean
  onSelect: () => void
  style?: CSSProperties
}

export function TimelineNode({
  event,
  isPast,
  isSelected,
  onSelect,
  style
}: TimelineNodeProps): React.JSX.Element {
  const isRunning = event.status === EventStatus.Running && event.finishedAt == null
  return (
    <div
      className={`tl-node ${isSelected ? 'selected' : ''} ${isPast ? 'past' : ''} ${isRunning ? 'running' : ''}`}
      onClick={onSelect}
      style={style}
    >
      <div className={`tl-dot ${isPast ? 'past' : 'future'} ${isRunning ? 'running' : ''}`} />
      <div className="tl-node-card">
        <EventIcon size={38} />
        <div className="tl-node-info">
          <span className="tl-node-title">{event.title}</span>
          <span className="tl-node-desc">{event.prompt}</span>
        </div>
        <div className="tl-node-meta">
          {isRunning ? (
            <span className="tl-pill-running">
              <span className="tl-pill-running-dot" />
              Running…
            </span>
          ) : (
            <span className="tl-node-time">{formatEventTime(event.scheduledTime)}</span>
          )}
          {event.isNew && <span className="tl-pill-new">NEW</span>}
        </div>
      </div>
    </div>
  )
}
