import { EventStatus, AgentStatus } from './enums'

export { EventStatus }

export interface TimelineEvent {
  id: string
  agentId: string
  title: string
  prompt: string
  scheduledTime: number
  dayKey: string
  status: EventStatus
  agentStatus: AgentStatus
  exitCode?: number | null
  error?: string
  /** When the run finished. Unset means in-flight (or never ran). */
  finishedAt?: number
  /** Self-graded 0–10 score from the run's nous-report block. */
  score?: number | null
  isNew?: boolean
}
