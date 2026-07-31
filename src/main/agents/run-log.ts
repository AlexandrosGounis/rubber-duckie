import type { MonitoringAgent, AgentExecutionLog } from '../../shared/agent-types'
import { parseStreamLog } from '../../shared/stream-log'
import { parseRunReport, effectiveScore } from '../../shared/run-report'
import { existsSync, readFileSync } from 'fs'

export const MAX_LOG_ENTRIES = 50

export function appendLog(agent: MonitoringAgent, log: AgentExecutionLog): void {
  agent.executionLog.push(log)
  if (agent.executionLog.length > MAX_LOG_ENTRIES) {
    agent.executionLog = agent.executionLog.slice(-MAX_LOG_ENTRIES)
  }
}

export function hasInflightRun(agent: MonitoringAgent): boolean {
  return agent.executionLog.some((l) => l.finishedAt == null && !l.error)
}

/** Session id from the most recent run, for tasks predating `agent.sessionId`. */
export function lastSessionId(agent: MonitoringAgent): string | null {
  for (let i = agent.executionLog.length - 1; i >= 0; i--) {
    const sid = agent.executionLog[i].sessionId
    if (sid) return sid
  }
  return null
}

/** Copy the terminal `result` event's metadata from the NDJSON log. Best-effort. */
export function stampStreamMeta(log: AgentExecutionLog): void {
  if (!log.logPath || !existsSync(log.logPath)) return
  try {
    const content = readFileSync(log.logPath, 'utf-8')
    const meta = parseStreamLog(content)
    if (meta.sessionId) log.sessionId = meta.sessionId
    log.costUsd = meta.costUsd
    log.durationMs = meta.durationMs
    log.numTurns = meta.numTurns
    log.toolUses = meta.toolUses
    log.model = meta.model
    const report = meta.finalText ? parseRunReport(meta.finalText) : null
    log.score = report ? effectiveScore(report) : null
    log.verdict = report?.verdict ?? null
    // A clean exit code but an error result still means the run failed.
    if (meta.isError && !log.error) log.error = 'Claude reported an error result.'
  } catch {
    // best-effort
  }
}

/** Stamp scores on pre-score-field runs; pin explicit null so each file is read once. */
export function backfillReportScores(agent: MonitoringAgent): void {
  for (const log of agent.executionLog) {
    if (log.finishedAt == null || log.score !== undefined) continue
    stampStreamMeta(log)
    if (log.score === undefined) log.score = null
  }
}
