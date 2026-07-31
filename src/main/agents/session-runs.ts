import type { MonitoringAgent, AgentExecutionLog } from '../../shared/agent-types'
import { nudgePrompt } from '../../shared/schedule'
import { spawnClaude } from '../claude/runner'
import { captureHeadSha } from '../claude/git-snapshot'
import { randomUUID } from 'crypto'
import type { RunHost } from './run-host'
import { appendLog, hasInflightRun, lastSessionId } from './run-log'
import { recordExit } from './run-lifecycle'

/**
 * Chat message into the task's session, recorded as its own occurrence.
 * Sent un-nudged — chat turns are a conversation, not a report. Starts the
 * session when the task has never run.
 */
export function continueSession(
  host: RunHost,
  id: string,
  message: string
): { success: boolean; error?: string } {
  const agent = host.getAgent(id)
  if (!agent) return { success: false, error: 'Task not found' }
  if (hasInflightRun(agent)) {
    return { success: false, error: 'Claude is still working on this task' }
  }
  const resume = agent.sessionId ?? lastSessionId(agent)
  if (resume && !agent.sessionId) agent.sessionId = resume
  if (!resume) agent.sessionId = randomUUID()
  spawnFollowUp(host, agent, message, {
    resumeSessionId: resume ?? undefined,
    freshSessionId: resume ? undefined : agent.sessionId!
  })
  return { success: true }
}

/**
 * Resume a finished run's session as a new occurrence. Explicit user action:
 * bypasses the one-shot guard without un-completing the agent.
 */
export function continueRun(
  host: RunHost,
  id: string,
  sourceScheduledFor: number,
  followUpPrompt: string
): void {
  const agent = host.getAgent(id)
  if (!agent) return
  const source = agent.executionLog.find((l) => l.scheduledFor === sourceScheduledFor)
  const sessionId = source?.sessionId
  if (!sessionId) return
  if (!agent.sessionId) agent.sessionId = sessionId
  spawnFollowUp(host, agent, nudgePrompt(followUpPrompt), {
    resumeSessionId: sessionId,
    resumedFrom: sourceScheduledFor,
    displayPrompt: followUpPrompt
  })
}

interface FollowUpOpts {
  resumeSessionId?: string
  freshSessionId?: string
  resumedFrom?: number
  /** What to record as the user's message when `prompt` was nudged. */
  displayPrompt?: string
}

/** New occurrence keyed `Date.now()` (own log file) threaded onto a session. */
function spawnFollowUp(
  host: RunHost,
  agent: MonitoringAgent,
  prompt: string,
  opts: FollowUpOpts
): void {
  const scheduledFor = Date.now()
  const logPath = host.logPathFor(agent.id, scheduledFor)
  const log: AgentExecutionLog = {
    scheduledFor,
    startedAt: Date.now(),
    logPath,
    sessionId: opts.resumeSessionId ?? opts.freshSessionId,
    prompt: opts.displayPrompt ?? prompt
  }
  if (opts.resumedFrom != null) log.resumedFrom = opts.resumedFrom

  try {
    const { pid } = spawnClaude({
      prompt,
      cwd: agent.cwd,
      logPath,
      resumeSessionId: opts.resumeSessionId,
      sessionId: opts.resumeSessionId ? undefined : opts.freshSessionId,
      model: agent.model,
      effort: agent.effort,
      onExit: (code) => recordExit(host, agent.id, scheduledFor, code)
    })
    log.pid = pid ?? undefined
    agent.lastRunAt = Date.now()
    captureHeadSha(agent.cwd).then((sha) => {
      log.startHeadSha = sha
      host.notifyChange()
    })
  } catch (err) {
    log.error = err instanceof Error ? err.message : String(err)
    log.finishedAt = Date.now()
  }

  appendLog(agent, log)
  host.notifyChange()
  if (log.error) host.runFinished(agent, log)
}
