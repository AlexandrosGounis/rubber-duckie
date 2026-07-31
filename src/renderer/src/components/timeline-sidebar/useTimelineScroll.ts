import { useRef, useEffect, useCallback, useState } from 'react'
import { todayKey, dayRange, addDays } from '../../../../shared/date-utils'

const PAST_DAYS = 14
const FUTURE_DAYS = 7
const LOAD_MORE = 14

interface TimelineScroll {
  trackRef: React.RefObject<HTMLDivElement | null>
  nowRef: React.RefObject<HTMLDivElement | null>
  dayKeys: string[]
  today: string
  scrollToNow: () => void
}

/** Day-window state plus scroll wiring: initial jump-to-now, midnight rollover,
 * and infinite day loading at both ends of the track. */
export function useTimelineScroll(
  jumpToNowRef?: React.MutableRefObject<(() => void) | null>
): TimelineScroll {
  const trackRef = useRef<HTMLDivElement>(null)
  const nowRef = useRef<HTMLDivElement>(null)
  const didInitialScroll = useRef(false)

  const [dayKeys, setDayKeys] = useState(() => dayRange(todayKey(), PAST_DAYS, FUTURE_DAYS))
  const [currentDay, setCurrentDay] = useState(todayKey)

  useEffect(() => {
    const id = setInterval(() => {
      const t = todayKey()
      if (t !== currentDay) {
        setCurrentDay(t)
        setDayKeys(dayRange(t, PAST_DAYS, FUTURE_DAYS))
        didInitialScroll.current = false
      }
    }, 30_000)
    return () => clearInterval(id)
  }, [currentDay])

  const scrollToNow = useCallback(() => {
    if (!nowRef.current || !trackRef.current) return
    const track = trackRef.current
    const nowTop =
      nowRef.current.getBoundingClientRect().top -
      track.getBoundingClientRect().top +
      track.scrollTop
    track.scrollTo({ top: Math.max(0, nowTop - track.clientHeight * 0.22), behavior: 'smooth' })
  }, [])

  useEffect(() => {
    if (jumpToNowRef) jumpToNowRef.current = scrollToNow
  }, [scrollToNow, jumpToNowRef])

  // No dep array: retries every render until the "now" marker exists, then latches.
  useEffect(() => {
    if (didInitialScroll.current) return
    if (!nowRef.current || !trackRef.current) return
    const track = trackRef.current
    const nowTop =
      nowRef.current.getBoundingClientRect().top -
      track.getBoundingClientRect().top +
      track.scrollTop
    track.scrollTop = Math.max(0, nowTop - track.clientHeight * 0.22)
    didInitialScroll.current = true
  })

  useEffect(() => {
    const container = trackRef.current
    if (!container) return

    const handleScroll = (): void => {
      if (container.scrollTop < 50) {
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
      if (distFromBottom < 50) {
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

  return { trackRef, nowRef, dayKeys, today: currentDay, scrollToNow }
}
