import type { MonitoringAgent } from '../../../../shared/agent-types'
import { DEFAULT_SCHEDULE, todayDateString } from '../schedule/schedule-utils'
import type { ScheduleData } from '../schedule/schedule-utils'

export function scheduleFromAgent(agent: MonitoringAgent | null): ScheduleData {
  if (!agent) return { ...DEFAULT_SCHEDULE, date: todayDateString() }
  const anchor = agent.scheduledTime ?? agent.startTimestamp
  const d = new Date(anchor)
  let h = d.getHours()
  const m = d.getMinutes()
  const period: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM'
  if (h === 0) h = 12
  else if (h > 12) h -= 12
  const y = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return {
    mode: agent.oneShot ? 'once' : 'recurring',
    hour: h,
    minute: m,
    period,
    days: agent.scheduleDays?.length ? agent.scheduleDays : [1, 2, 3, 4, 5],
    date: `${y}-${mo}-${day}`
  }
}
