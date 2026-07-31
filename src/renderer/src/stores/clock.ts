import { create } from 'zustand'

function formatNow(): string {
  return new Date()
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase()
}

interface ClockState {
  time: string
}

export const useClockStore = create<ClockState>()(() => ({
  time: formatNow()
}))

// Single global timer — schedules at exact minute boundaries.
// Runs once on import; every subscriber re-renders only when `time` changes.
function tick(): void {
  useClockStore.setState({ time: formatNow() })
  const now = new Date()
  const ms = (60 - now.getSeconds()) * 1000 - now.getMilliseconds()
  setTimeout(tick, Math.max(ms, 100))
}

// Kick off the first tick at the next minute boundary
const now = new Date()
const msToNext = (60 - now.getSeconds()) * 1000 - now.getMilliseconds()
setTimeout(tick, Math.max(msToNext, 100))
