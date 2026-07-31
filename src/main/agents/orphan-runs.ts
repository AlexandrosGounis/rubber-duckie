import type { MonitoringAgent } from '../../shared/agent-types'
import { stampStreamMeta } from './run-log'

const ORPHAN_POLL_MS = 5_000

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Watches runs left in flight by an app restart. Poller key = `${agentId}|${scheduledFor}`. */
export class OrphanWatcher {
  private pollers = new Map<string, ReturnType<typeof setInterval>>()

  constructor(private onDead: (agentId: string, scheduledFor: number) => void) {}

  /** In-flight entries: no pid → unknown; pid alive → poll for exit; pid dead → finalize. */
  sweep(agent: MonitoringAgent): void {
    for (const log of agent.executionLog) {
      if (log.finishedAt != null || log.error) continue
      if (log.pid == null) {
        log.error = 'Run state unknown — app restarted with no pid recorded.'
        log.finishedAt = Date.now()
        continue
      }
      if (isProcessAlive(log.pid)) {
        this.startPoller(agent.id, log.scheduledFor, log.pid)
      } else {
        log.exitCode = null
        log.finishedAt = Date.now()
        // May have completed cleanly while the app was closed — recover the result first.
        stampStreamMeta(log)
        if (!log.error && log.numTurns == null && log.costUsd == null) {
          log.error = 'App was closed before this run finished — exit status not captured.'
        }
      }
    }
  }

  private startPoller(agentId: string, scheduledFor: number, pid: number): void {
    const key = `${agentId}|${scheduledFor}`
    if (this.pollers.has(key)) return
    const timer = setInterval(() => {
      if (!isProcessAlive(pid)) {
        clearInterval(timer)
        this.pollers.delete(key)
        this.onDead(agentId, scheduledFor)
      }
    }, ORPHAN_POLL_MS)
    this.pollers.set(key, timer)
  }

  stopAll(): void {
    for (const t of this.pollers.values()) clearInterval(t)
    this.pollers.clear()
  }
}
