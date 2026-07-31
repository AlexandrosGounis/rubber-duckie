// Nudge appended AFTER the user's prompt (soft steer, not a wrapper). The
// `nous-report` fence is the contract src/shared/run-report parses; when
// Claude skips it, the renderer falls back to the raw transcript.
const PROMPT_NUDGE_SUFFIX = `

---
After completing the task, end your response with a brief human-readable summary, then a fenced \`nous-report\` block on its own using exactly this template:

\`\`\`nous-report
verdict: DONE | PARTIAL | BLOCKED
score: <integer 0-10 — your honest confidence that the work is complete AND correct; grade like a strict teacher, 10 is rare>
summary: <exactly ONE sentence, max 20 words, describing the outcome>
changed:
  - <relative/path/to/file>
followups:
  - <a concrete follow-up task worth running next>
  - <another, if there is one — give 1 to 3, most valuable first>
\`\`\`

Use DONE only if the task is fully finished. Use PARTIAL when you made progress but something remains. Use BLOCKED when you could not make meaningful progress. Score honestly: verified-by-tests work scores high; unverified or partial work scores 6 or below. Omit \`changed:\` entries (or use \`changed: []\`) if no files were touched. Always suggest at least one followup.`

export function nudgePrompt(userPrompt: string): string {
  const trimmed = userPrompt.trimEnd()
  if (trimmed.length === 0) return PROMPT_NUDGE_SUFFIX.trimStart()
  return trimmed + PROMPT_NUDGE_SUFFIX
}

export interface ScheduleData {
  mode: 'once' | 'recurring'
  hour: number // 1-12
  minute: number // 0-59
  period: 'AM' | 'PM'
  days: number[] // recurring only; 0=Sun..6=Sat
  date: string // YYYY-MM-DD, only consulted when mode === 'once'
}

export const DEFAULT_DAYS = [1, 2, 3, 4, 5]

export const DEFAULT_SCHEDULE: ScheduleData = {
  mode: 'recurring',
  hour: 9,
  minute: 0,
  period: 'AM',
  days: DEFAULT_DAYS,
  date: todayDateString()
}

export function todayDateString(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * ScheduleData → unix-ms target. `once`: a past moment bumps forward by whole
 * days until future ("5pm" picked at 6pm means tomorrow at 5pm, and a past
 * date keeps bumping). `recurring`: next future moment whose day-of-week is in
 * `days` (today counts if its time is still ahead). `now` is injectable for
 * deterministic tests.
 */
export function computeScheduledTime(s: ScheduleData, now: Date = new Date()): number {
  let h24 = s.hour % 12
  if (s.period === 'PM') h24 += 12

  if (s.mode === 'once') {
    const [y, m, d] = s.date.split('-').map(Number)
    const target = new Date(y, (m || 1) - 1, d || 1, h24, s.minute, 0, 0)
    while (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1)
    }
    return target.getTime()
  }

  const target = new Date(now)
  target.setHours(h24, s.minute, 0, 0)
  const days = s.days.length > 0 ? s.days : DEFAULT_DAYS

  for (let i = 0; i < 7; i++) {
    const candidate = new Date(target)
    candidate.setDate(target.getDate() + i)
    if (!days.includes(candidate.getDay())) continue
    if (candidate.getTime() > now.getTime()) return candidate.getTime()
  }
  return target.getTime() + 7 * 86_400_000
}

/** "Tomorrow at 5:00 PM", "Today at 9:30 AM", "Mon Mar 12 at 9:00 AM". */
export function formatSchedulePreview(s: ScheduleData, now: Date = new Date()): string {
  const t = computeScheduledTime(s, now)
  const d = new Date(t)
  const time = d
    .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s+/g, ' ')

  const dayKey = todayDateString(d)
  const today = todayDateString(now)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const tomorrowKey = todayDateString(tomorrow)

  if (s.mode === 'recurring') {
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const days = s.days.length > 0 ? s.days : DEFAULT_DAYS
    const isWeekdays = days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))
    const isEveryday = days.length === 7
    let cadence: string
    if (isEveryday) cadence = 'Every day'
    else if (isWeekdays) cadence = 'Weekdays'
    else cadence = days.map((d) => labels[d]).join(', ')
    return `${cadence} at ${time} (next: ${dayKey === today ? 'today' : dayKey === tomorrowKey ? 'tomorrow' : labels[d.getDay()]})`
  }

  if (dayKey === today) return `Today at ${time}`
  if (dayKey === tomorrowKey) return `Tomorrow at ${time}`
  return (
    d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ` at ${time}`
  )
}
