import type { MonitoringAgent, AgentExecutionLog } from '../../shared/agent-types'

/** Scheduler internals the run-spawning modules operate through. */
export interface RunHost {
  getAgent(id: string): MonitoringAgent | undefined
  logPathFor(agentId: string, scheduledFor: number): string
  clearTimer(id: string): void
  scheduleNext(id: string): void
  notifyChange(): void
  runFinished(agent: MonitoringAgent, log: AgentExecutionLog): void
}
