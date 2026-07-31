import type { MonitoringAgent, AgentExecutionLog } from '../../shared/agent-types'
import { AgentStatus } from '../../shared/enums'
import { nextOccurrence, pruneSkippedOccurrences } from '../../shared/models/occurrence'
import { join } from 'path'
import type { RunHost } from './run-host'
import { backfillReportScores, hasInflightRun } from './run-log'
import { OrphanWatcher } from './orphan-runs'
import { OccurrenceTimers } from './occurrence-timers'
import { executeRun, recordExit } from './run-lifecycle'
import { continueRun, continueSession } from './session-runs'

export interface AgentSchedulerOptions {
  runsDir: string
  /** Fired when a run finishes; main hooks this up to OS notifications. */
  onRunFinished?: (agent: MonitoringAgent, log: AgentExecutionLog) => void
}

export class AgentScheduler {
  private agents = new Map<string, MonitoringAgent>()
  private onChange: (agents: MonitoringAgent[]) => void
  private runsDir: string
  private onRunFinished?: (agent: MonitoringAgent, log: AgentExecutionLog) => void
  private timers: OccurrenceTimers
  private orphans: OrphanWatcher
  private host: RunHost = {
    getAgent: (id) => this.agents.get(id),
    logPathFor: (agentId, scheduledFor) => this.logPathFor(agentId, scheduledFor),
    clearTimer: (id) => this.timers.clear(id),
    scheduleNext: (id) => this.scheduleNext(id),
    notifyChange: () => this.notifyChange(),
    runFinished: (agent, log) => this.onRunFinished?.(agent, log)
  }

  constructor(onChange: (agents: MonitoringAgent[]) => void, options: AgentSchedulerOptions) {
    this.onChange = onChange
    this.runsDir = options.runsDir
    this.onRunFinished = options.onRunFinished
    this.orphans = new OrphanWatcher((agentId, scheduledFor) =>
      recordExit(this.host, agentId, scheduledFor, null)
    )
    this.timers = new OccurrenceTimers(() => {
      const now = Date.now()
      for (const agent of this.agents.values()) {
        agent.skippedOccurrences = pruneSkippedOccurrences(agent.skippedOccurrences, now)
      }
    })
  }

  loadAgents(agents: MonitoringAgent[]): void {
    for (const agent of agents) {
      this.agents.set(agent.id, agent)
      this.orphans.sweep(agent)
      backfillReportScores(agent)
    }
    this.scheduleAll()
  }

  addAgent(agent: MonitoringAgent): void {
    this.agents.set(agent.id, agent)
    if (agent.status === AgentStatus.Active) {
      this.scheduleNext(agent.id)
    }
    this.notifyChange()
  }

  updateAgent(id: string, patch: Partial<MonitoringAgent>): void {
    const agent = this.agents.get(id)
    if (!agent) return
    // Completed tasks are frozen — unless the patch clears finalTimestamp (revival).
    if (agent.finalTimestamp !== null && patch.finalTimestamp !== null) return
    Object.assign(agent, patch)
    if (agent.status === AgentStatus.Active) {
      this.scheduleNext(id)
    } else {
      this.timers.clear(id)
    }
    this.notifyChange()
  }

  pauseAgent(id: string): void {
    this.timers.clear(id)
    const agent = this.agents.get(id)
    if (agent && agent.status === AgentStatus.Active && agent.finalTimestamp === null) {
      agent.status = AgentStatus.Paused
      this.notifyChange()
    }
  }

  resumeAgent(id: string): void {
    const agent = this.agents.get(id)
    if (
      agent &&
      agent.finalTimestamp === null &&
      (agent.status === AgentStatus.Paused || agent.status === AgentStatus.Error)
    ) {
      agent.status = AgentStatus.Active
      agent.errorCount = 0
      this.scheduleNext(id)
      this.notifyChange()
    }
  }

  deleteAgent(id: string): void {
    this.timers.clear(id)
    this.agents.delete(id)
    this.notifyChange()
  }

  getAgents(): MonitoringAgent[] {
    return Array.from(this.agents.values())
  }

  getAgent(id: string): MonitoringAgent | undefined {
    return this.agents.get(id)
  }

  stopAll(): void {
    this.timers.stopAll()
    this.orphans.stopAll()
  }

  async runNow(id: string, scheduledFor?: number): Promise<void> {
    const agent = this.agents.get(id)
    if (!agent) return
    if (hasInflightRun(agent)) return
    // A completed one-shot stays completed — "run now" continues its session instead.
    if (agent.finalTimestamp !== null) {
      this.continueSession(id, agent.prompt)
      return
    }
    this.timers.clear(id)
    if (agent.status !== AgentStatus.Active) {
      agent.status = AgentStatus.Active
      agent.errorCount = 0
    }
    const sf = scheduledFor ?? nextOccurrence(agent, Date.now() - 1) ?? Date.now()
    executeRun(this.host, id, sf)
  }

  hasInflightRun(agent: MonitoringAgent): boolean {
    return hasInflightRun(agent)
  }

  continueSession(id: string, message: string): { success: boolean; error?: string } {
    return continueSession(this.host, id, message)
  }

  continueRun(id: string, sourceScheduledFor: number, followUpPrompt: string): void {
    continueRun(this.host, id, sourceScheduledFor, followUpPrompt)
  }

  skip(id: string, scheduledFor: number): void {
    const agent = this.agents.get(id)
    if (!agent || agent.finalTimestamp !== null) return
    if (!agent.skippedOccurrences.includes(scheduledFor)) {
      agent.skippedOccurrences.push(scheduledFor)
    }
    if (this.timers.pendingAt(id) === scheduledFor) {
      this.scheduleNext(id)
    }
    this.notifyChange()
  }

  unskip(id: string, scheduledFor: number): void {
    const agent = this.agents.get(id)
    if (!agent) return
    agent.skippedOccurrences = agent.skippedOccurrences.filter((t) => t !== scheduledFor)
    this.notifyChange()
  }

  /** Stable across restarts so the renderer can find the file later. */
  logPathFor(agentId: string, scheduledFor: number): string {
    return join(this.runsDir, agentId, `${scheduledFor}.log`)
  }

  private scheduleAll(): void {
    for (const agent of this.agents.values()) {
      if (agent.finalTimestamp !== null) continue
      if (agent.status === AgentStatus.Active) {
        this.scheduleNext(agent.id)
      }
    }
    this.notifyChange()
  }

  private scheduleNext(id: string): void {
    this.timers.clear(id)
    const agent = this.agents.get(id)
    if (!agent || agent.finalTimestamp !== null || agent.status !== AgentStatus.Active) return
    const now = Date.now()
    const next = nextOccurrence(agent, now)
    if (next === null) return
    agent.scheduledTime = next
    this.timers.arm(id, next, now, () => executeRun(this.host, id, next))
  }

  private notifyChange(): void {
    this.onChange(Array.from(this.agents.values()))
  }
}
