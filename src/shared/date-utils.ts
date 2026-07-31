export function dayKey(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayKey(): string {
  return dayKey(Date.now())
}

export function dayKeyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function dayLabel(key: string): string {
  const today = todayKey()
  if (key === today) return 'Today'

  const yesterday = addDays(today, -1)
  if (key === yesterday) return 'Yesterday'

  const tomorrow = addDays(today, 1)
  if (key === tomorrow) return 'Tomorrow'

  const date = dayKeyToDate(key)
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  })
}

export function addDays(key: string, n: number): string {
  const d = dayKeyToDate(key)
  d.setDate(d.getDate() + n)
  return dayKey(d.getTime())
}

export function dayRange(center: string, pastN: number, futureN: number): string[] {
  const keys: string[] = []
  for (let i = -pastN; i <= futureN; i++) {
    keys.push(addDays(center, i))
  }
  return keys
}

export function minuteOfDay(ts: number): number {
  const d = new Date(ts)
  return d.getHours() * 60 + d.getMinutes()
}

export function timestampForMinute(key: string, minute: number): number {
  const d = dayKeyToDate(key)
  d.setHours(Math.floor(minute / 60), minute % 60, 0, 0)
  return d.getTime()
}

export function isAgentActiveOnDay(
  agent: { startTimestamp: number; finalTimestamp: number | null },
  key: string
): boolean {
  const dayStart = dayKeyToDate(key).getTime()
  const dayEnd = dayStart + 86_400_000

  if (agent.startTimestamp >= dayEnd) return false
  if (agent.finalTimestamp !== null && agent.finalTimestamp < dayStart) return false

  return true
}
