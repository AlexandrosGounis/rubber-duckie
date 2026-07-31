import type { AgentExecutionLog } from '../../shared/agent-types'
import { AgentStatus } from '../../shared/enums'
import { nudgePrompt } from '../../shared/schedule'
import { spawnClaude } from '../claude/runner'
import { enhancePrompt } from '../claude/enhance'
import { captureHeadSha, captureDiffSidecars } from '../claude/git-snapshot'
import { randomUUID } from 'crypto'
import type { RunHost } from './run-host'
import { appendLog, lastSessionId, stampStreamMeta } from './run-log'

export function executeRun(host: RunHost, id: string, scheduledFor: number): void {
  const agent = host.getAgent(id)
  if (!agent || agent.status !== AgentStatus.Active || agent.finalTimestamp !== null) return

  const logPath = host.logPathFor(id, scheduledFor)
  // One persistent session per task: first run pins a fresh id, later runs resume it.
  const resume = agent.sessionId ?? lastSessionId(agent)
  if (!resume) agent.sessionId = randomUUID()
  else if (!agent.sessionId) agent.sessionId = resume
  const log: AgentExecutionLog = {
    scheduledFor,
    startedAt: Date.now(),
    logPath,
    sessionId: agent.sessionId,
    prompt: agent.prompt
  }

  appendLog(agent, log)
  agent.lastRunAt = Date.now()

  // Finalize the schedule before the async enhance+spawn.
  if (agent.oneShot) {
    agent.finalTimestamp = scheduledFor
    host.clearTimer(id)
  } else {
    host.scheduleNext(id)
  }

  // Renderer treats a log with no pid and no finishedAt as the "enhancing prompt" phase.
  host.notifyChange()

  void enhanceAndSpawn(host, id, log, resume ?? undefined)
}

async function enhanceAndSpawn(
  host: RunHost,
  id: string,
  log: AgentExecutionLog,
  resumeSessionId?: string
): Promise<void> {
  let agent = host.getAgent(id)
  if (!agent) return

  // Resumed runs skip enhancement — the session already has full context.
  const enhanced = resumeSessionId ? null : await enhancePrompt(agent.prompt, agent.cwd)

  // The agent may have been deleted while the enhancement ran.
  agent = host.getAgent(id)
  if (!agent || !agent.executionLog.includes(log)) return
  if (enhanced) log.enhancedPrompt = enhanced

  try {
    const { pid } = spawnClaude({
      prompt: nudgePrompt(enhanced ?? agent.prompt),
      cwd: agent.cwd,
      logPath: log.logPath!,
      sessionId: resumeSessionId ? undefined : log.sessionId,
      resumeSessionId,
      model: agent.model,
      effort: agent.effort,
      onExit: (code) => recordExit(host, id, log.scheduledFor, code)
    })
    log.pid = pid ?? undefined
    agent.errorCount = 0
    if (agent.oneShot) agent.status = AgentStatus.Completed
    // SHA snapshot races the spawn by a few ms; diff capture in recordExit tolerates it.
    captureHeadSha(agent.cwd).then((sha) => {
      log.startHeadSha = sha
      host.notifyChange()
    })
  } catch (err) {
    log.error = err instanceof Error ? err.message : String(err)
    log.finishedAt = Date.now()
    agent.errorCount++
    if (agent.errorCount >= agent.maxConsecutiveErrors) {
      agent.status = AgentStatus.Error
      host.clearTimer(id)
    }
  }

  host.notifyChange()

  // Spawn failure means no exit event is coming — fire the finished hook now.
  if (log.error) host.runFinished(agent, log)
}

export function recordExit(
  host: RunHost,
  id: string,
  scheduledFor: number,
  code: number | null
): void {
  const agent = host.getAgent(id)
  if (!agent) return
  const log = agent.executionLog.find((l) => l.scheduledFor === scheduledFor)
  if (!log) return
  log.exitCode = code
  log.finishedAt = Date.now()
  stampStreamMeta(log)
  // The stream's session id is ground truth — keep the task-level pointer in sync.
  if (log.sessionId && agent.sessionId !== log.sessionId) {
    agent.sessionId = log.sessionId
  }
  host.notifyChange()
  host.runFinished(agent, log)

  // Sidecar diff capture is best-effort, fire-and-forget.
  if (log.startHeadSha && agent.cwd) {
    captureDiffSidecars({
      cwd: agent.cwd,
      startSha: log.startHeadSha,
      basePath: host.logPathFor(id, scheduledFor)
    }).then(() => host.notifyChange())
  }
}
