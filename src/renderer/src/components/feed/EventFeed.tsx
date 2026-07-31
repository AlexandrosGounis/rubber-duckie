import { Fragment, useRef, useEffect, useMemo, useCallback, useState } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import { EventStatus } from '../../../../shared/enums'
import { buildFeedItems } from '../../utils/timeline'
import { todayKey, dayRange, addDays } from '../../../../shared/date-utils'
import { FeedEventCard } from './FeedEventCard'
import { NowMarker } from './NowMarker'
import { DayHeader } from './DayHeader'
import './feed.css'

const PAST_DAYS = 14
const FUTURE_DAYS = 7
const LOAD_MORE = 14

interface EventFeedProps {
  agents: MonitoringAgent[]
  selectedEventId: string | null
  scrollTrigger?: number
  onRunNow: (eventId: string) => void
  onSkip: (eventId: string) => void
  onSelectEvent?: (eventId: string) => void
  onModify?: (eventId: string) => void
  onReport?: (eventId: string) => void
  onCreateTask?: () => void
  jumpToNowRef?: React.MutableRefObject<(() => void) | null>
}

export function EventFeed({
  agents,
  selectedEventId,
  scrollTrigger,
  onRunNow,
  onSkip,
  onSelectEvent,
  onModify,
  onReport,
  onCreateTask,
  jumpToNowRef
}: EventFeedProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const nowRef = useRef<HTMLDivElement>(null)
  const didInitialScroll = useRef(false)

  const [dayKeys, setDayKeys] = useState(() => dayRange(todayKey(), PAST_DAYS, FUTURE_DAYS))
  const [currentDay, setCurrentDay] = useState(todayKey)

  const items = useMemo(() => buildFeedItems(agents, dayKeys), [agents, dayKeys])

  const nextUpId = useMemo(() => {
    const nowIdx = items.findIndex((i) => i.type === 'now-marker')
    if (nowIdx === -1) return null
    for (let i = nowIdx + 1; i < items.length; i++) {
      const it = items[i]
      if (
        it.type === 'event' &&
        it.event.status !== EventStatus.Completed &&
        it.event.status !== EventStatus.Skipped
      ) {
        return it.event.id
      }
    }
    return null
  }, [items])

  useEffect(() => {
    const id = setInterval(() => {
      const today = todayKey()
      if (today !== currentDay) {
        setCurrentDay(today)
        setDayKeys(dayRange(today, PAST_DAYS, FUTURE_DAYS))
        didInitialScroll.current = false
      }
    }, 30_000)
    return () => clearInterval(id)
  }, [currentDay])

  const scrollToNow = useCallback(() => {
    if (!nowRef.current || !scrollRef.current) return
    const container = scrollRef.current
    const el = nowRef.current
    const top = el.offsetTop - container.clientHeight * 0.1
    container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }, [])

  useEffect(() => {
    if (jumpToNowRef) jumpToNowRef.current = scrollToNow
  }, [scrollToNow, jumpToNowRef])

  useEffect(() => {
    if (didInitialScroll.current) return
    if (!nowRef.current || !scrollRef.current) return
    const container = scrollRef.current
    const el = nowRef.current
    const top = el.offsetTop - container.clientHeight * 0.1
    container.scrollTop = Math.max(0, top)
    didInitialScroll.current = true
  })

  // Only auto-scroll when scrollTrigger changes (e.g., sidebar click).
  // Clicking an event in the feed itself updates selectedEventId but
  // intentionally does NOT trigger a scroll.
  useEffect(() => {
    if (!scrollTrigger) return
    if (!selectedEventId) return
    const el = document.getElementById(`feed-event-${selectedEventId}`)
    if (!el || !scrollRef.current) return
    const container = scrollRef.current
    const top = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2
    container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollTrigger])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return

    const handleScroll = (): void => {
      if (container.scrollTop < 100) {
        const prevHeight = container.scrollHeight
        setDayKeys((prev) => {
          const oldest = prev[0]
          const more: string[] = []
          for (let i = LOAD_MORE; i >= 1; i--) more.push(addDays(oldest, -i))
          return [...more, ...prev]
        })
        requestAnimationFrame(() => {
          container.scrollTop += container.scrollHeight - prevHeight
        })
      }

      const distFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight
      if (distFromBottom < 100) {
        setDayKeys((prev) => {
          const newest = prev[prev.length - 1]
          const more: string[] = []
          for (let i = 1; i <= LOAD_MORE; i++) more.push(addDays(newest, i))
          return [...prev, ...more]
        })
      }
    }

    container.addEventListener('scroll', handleScroll, { passive: true })
    return () => container.removeEventListener('scroll', handleScroll)
  }, [])

  if (agents.length === 0) {
    return (
      <div className="feed-empty">
        <div className="feed-empty-inner">
          <div className="feed-empty-text">Create your first task</div>
          <button className="feed-empty-btn" onClick={onCreateTask}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path
                d="M7 1.5V12.5M1.5 7H12.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            Create Task
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="feed-scroll" ref={scrollRef}>
      <div className="feed-container">
        {items.map((item, idx) => {
          const next = items[idx + 1]
          const lineAfter =
            (item.type === 'event' || item.type === 'day-header') &&
            next != null &&
            next.type !== 'now-marker'

          if (item.type === 'day-header') {
            return (
              <Fragment key={`dh-${item.dayKey}`}>
                <DayHeader label={item.label} isToday={item.isToday} />
                {lineAfter && (
                  <div className="feed-now-wrapper">
                    <div className="feed-now-line" />
                  </div>
                )}
              </Fragment>
            )
          }
          if (item.type === 'now-marker') {
            return (
              <div key="now" ref={nowRef} className="feed-now-wrapper">
                <NowMarker />
              </div>
            )
          }
          return (
            <Fragment key={item.event.id}>
              <div
                id={`feed-event-${item.event.id}`}
                className="feed-event-wrapper"
                onClick={() => onSelectEvent?.(item.event.id)}
                style={{ cursor: onSelectEvent ? 'pointer' : undefined }}
              >
                <FeedEventCard
                  event={item.event}
                  isNextUp={item.event.id === nextUpId}
                  onRunNow={() => onRunNow(item.event.id)}
                  onSkip={() => onSkip(item.event.id)}
                  onModify={() => onModify?.(item.event.id)}
                  onReport={() => onReport?.(item.event.id)}
                />
              </div>
              {lineAfter && (
                <div className="feed-now-wrapper">
                  <div className="feed-now-line" />
                </div>
              )}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
