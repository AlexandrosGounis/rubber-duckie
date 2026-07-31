import { useState, useEffect } from 'react'
import type { TimelineEvent } from '../../../../shared/timeline-types'
import { EventStatus, AgentStatus } from '../../../../shared/enums'
import { EventIcon } from '../shared/EventIcon'
import { SettingsIcon, ThunderIcon, SkipIcon, ResultIcon } from '../../assets/icons/AppIcons'
import { ScoreCircle } from '../run-report/ScoreCircle'
import { formatEventTime } from '../../utils/timeline'

interface FeedEventCardProps {
  event: TimelineEvent
  isNextUp?: boolean
  onRunNow: () => void
  onSkip: () => void
  onModify: () => void
  onReport: () => void
}

/**
 * One unified feed card. The right-side action button morphs based on event
 * status:
 *
 *   Upcoming           → "Run Now"     (also a Skip button alongside)
 *   Pressed Run Now    → "Starting…"   (local pending state)
 *   Status flips Running → "Running…"  (driven by props, disabled, spinner)
 *   Completed          → "Report"      (opens the report card)
 *   Skipped            → no button
 */
export function FeedEventCard({
  event,
  isNextUp,
  onRunNow,
  onSkip,
  onModify,
  onReport
}: FeedEventCardProps): React.JSX.Element {
  const [localPending, setLocalPending] = useState(false)

  // Once the upstream event status flips off Upcoming (it became Running, or
  // completed quickly), the local "Starting…" pretense is no longer needed.
  useEffect(() => {
    if (event.status !== EventStatus.Upcoming) setLocalPending(false)
  }, [event.status, event.agentStatus])

  const isCompleted = event.status === EventStatus.Completed
  const isRunning = event.status === EventStatus.Running
  const isSkipped = event.status === EventStatus.Skipped
  const isPaused = event.agentStatus === AgentStatus.Paused

  const isFailedExit = isCompleted && event.exitCode != null && event.exitCode !== 0

  // ── Tint class for the card ──────────────────────────────────
  const tintCls = isCompleted
    ? isFailedExit || event.error
      ? 'feed-card--failed'
      : 'feed-card--completed'
    : isRunning
      ? 'feed-card--running'
      : isSkipped
        ? 'feed-card--skipped'
        : ''

  // ── Status pill ──────────────────────────────────────────────
  let pillLabel: string
  let pillCls: string
  if (isRunning) {
    pillLabel = 'Running…'
    pillCls = 'feed-pill--running'
  } else if (isCompleted) {
    if (event.error) {
      pillLabel = 'Error'
      pillCls = 'feed-pill--failed'
    } else if (isFailedExit) {
      pillLabel = `Exit ${event.exitCode}`
      pillCls = 'feed-pill--failed'
    } else {
      pillLabel = 'Done'
      pillCls = 'feed-pill--completed'
    }
  } else if (event.agentStatus === AgentStatus.Error) {
    pillLabel = 'Failed'
    pillCls = 'feed-pill--failed'
  } else if (isSkipped) {
    pillLabel = 'Skipped'
    pillCls = 'feed-pill--skipped'
  } else if (isPaused) {
    pillLabel = 'Paused'
    pillCls = 'feed-pill--paused'
  } else {
    pillLabel = 'Scheduled'
    pillCls = 'feed-pill--active'
  }

  // ── Morphing action button ───────────────────────────────────
  const handleRunClick = (e: React.MouseEvent): void => {
    e.stopPropagation()
    setLocalPending(true)
    onRunNow()
  }

  const handleReportClick = (e: React.MouseEvent): void => {
    e.stopPropagation()
    onReport()
  }

  let actionBtn: React.JSX.Element | null = null
  if (isCompleted) {
    actionBtn = (
      <button
        type="button"
        className="feed-action-run feed-action-report"
        onClick={handleReportClick}
      >
        <ResultIcon size={14} color="currentColor" />
        Report
      </button>
    )
  } else if (isRunning) {
    actionBtn = (
      <button type="button" className="feed-action-run feed-action-run--running" disabled>
        <span className="feed-action-spinner" />
        Running…
      </button>
    )
  } else if (localPending) {
    actionBtn = (
      <button type="button" className="feed-action-run feed-action-run--running" disabled>
        <span className="feed-action-spinner" />
        Starting…
      </button>
    )
  } else if (!isSkipped) {
    actionBtn = (
      <button type="button" className="feed-action-run" onClick={handleRunClick}>
        <ThunderIcon size={14} />
        Run Now
      </button>
    )
  }

  const showSkip = !isCompleted && !isSkipped && !isRunning && !isPaused && !localPending

  return (
    <div className={`feed-card feed-card-upcoming ${tintCls}`}>
      <div className="feed-card-header">
        <span className="feed-card-label">
          {isNextUp && !isCompleted && <span className="feed-card-next-up">Next Up: </span>}
          {event.title}
        </span>
        <span className="feed-card-scheduled">
          {event.isNew && !isCompleted && <span className="feed-pill feed-pill--new">NEW</span>}
          {/* When running, the morphing main button already says "Running…"
              — no need to double up with a pill. */}
          {!isRunning && <span className={`feed-pill ${pillCls}`}>{pillLabel}</span>}
          {formatEventTime(event.scheduledTime)}
        </span>
      </div>
      <div className="feed-card-body">
        <EventIcon size={48} />
        <p className="feed-card-detail feed-card-prompt">
          {event.error && !isCompleted ? event.error : event.prompt}
        </p>
        {isCompleted && event.score != null && (
          <div className="feed-score" title={`Claude graded this run ${event.score}/10`}>
            <ScoreCircle score={event.score} size={56} />
          </div>
        )}
      </div>
      <div className="feed-card-footer">
        <button
          className="feed-modify-btn"
          onClick={(e) => {
            e.stopPropagation()
            onModify()
          }}
        >
          <SettingsIcon size={14} color="currentColor" />
          {isCompleted ? 'Details' : 'Modify'}
        </button>
        <div className="feed-event-actions">
          {showSkip && (
            <button
              className="feed-action-skip"
              onClick={(e) => {
                e.stopPropagation()
                onSkip()
              }}
            >
              <SkipIcon size={14} />
              Skip
            </button>
          )}
          {actionBtn}
        </div>
      </div>
    </div>
  )
}
