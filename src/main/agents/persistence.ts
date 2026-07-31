import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import type { MonitoringAgent } from '../../shared/agent-types'
import { AgentStatus } from '../../shared/enums'
import { pruneSkippedOccurrences } from '../../shared/models/occurrence'

const TASKS_FILE = 'tasks.json'
const LEGACY_AGENTS_FILE = 'agents.json'
const MAX_PERSISTED_LOGS = 50

function isSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)
}

function getTasksPath(): string {
  return join(app.getPath('userData'), TASKS_FILE)
}

function getLegacyPath(): string {
  return join(app.getPath('userData'), LEGACY_AGENTS_FILE)
}

// Accepts current and earlier dev-build shapes. Entries missing the bare
// minimum (id, prompt) are dropped, not coerced — pre-pivot agents aren't
// recoverable as Claude prompts.
function coerce(raw: unknown): MonitoringAgent | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string') return null

  const prompt =
    (r.prompt as string | undefined) ??
    ((r.action as { params?: { task?: string } } | undefined)?.params?.task as
      | string
      | undefined) ??
    ''
  if (!prompt) return null

  const startTimestamp = (r.startTimestamp as number | undefined) ?? Date.now()
  const intervalMs = (r.intervalMs as number | undefined) ?? 86_400_000

  // Tasks written before task-level sessions get their session from the most
  // recent run that recorded one. A malformed id is dropped rather than
  // passed to `claude --resume` — the next run starts a fresh session.
  const rawLogs = Array.isArray(r.executionLog)
    ? (r.executionLog as MonitoringAgent['executionLog'])
    : []
  const lastSession =
    [...rawLogs].reverse().find((l) => isSessionId(l.sessionId))?.sessionId ?? null
  const ownSession = isSessionId(r.sessionId) ? (r.sessionId as string) : null

  return {
    id: r.id,
    title: (r.title as string) || 'Untitled Task',
    prompt,
    cwd: (r.cwd as string) || process.env.HOME || '',
    sessionId: ownSession ?? lastSession,
    model: (r.model as string | null | undefined) ?? null,
    effort: (r.effort as string | null | undefined) ?? null,
    status: (r.status as AgentStatus) || AgentStatus.Active,
    intervalMs,
    createdAt: (r.createdAt as number) || Date.now(),
    lastRunAt: (r.lastRunAt as number | null) ?? null,
    executionLog: rawLogs.map((l) => ({
      scheduledFor: l.scheduledFor,
      startedAt: l.startedAt,
      finishedAt: l.finishedAt,
      exitCode: l.exitCode,
      pid: l.pid,
      error: l.error,
      prompt: l.prompt,
      logPath: l.logPath,
      // Run metadata stamped after exit — dropping these would force a
      // log re-parse (score) or break session resume (sessionId).
      sessionId: l.sessionId,
      resumedFrom: l.resumedFrom,
      enhancedPrompt: l.enhancedPrompt,
      startHeadSha: l.startHeadSha,
      costUsd: l.costUsd,
      durationMs: l.durationMs,
      numTurns: l.numTurns,
      toolUses: l.toolUses,
      model: l.model,
      score: l.score,
      verdict: l.verdict
    })),
    errorCount: (r.errorCount as number) ?? 0,
    maxConsecutiveErrors: (r.maxConsecutiveErrors as number) ?? 5,
    scheduledTime: (r.scheduledTime as number | null) ?? null,
    startTimestamp,
    finalTimestamp: (r.finalTimestamp as number | null) ?? null,
    skippedOccurrences: Array.isArray(r.skippedOccurrences)
      ? (r.skippedOccurrences as number[])
      : [],
    scheduleDays: Array.isArray(r.scheduleDays) ? (r.scheduleDays as number[]) : [1, 2, 3, 4, 5],
    oneShot: (r.oneShot as boolean) ?? false
  }
}

export function loadAgents(): MonitoringAgent[] {
  const path = existsSync(getTasksPath())
    ? getTasksPath()
    : existsSync(getLegacyPath())
      ? getLegacyPath()
      : null
  if (!path) return []

  try {
    const data = JSON.parse(readFileSync(path, 'utf-8'))
    const list = Array.isArray(data) ? data : []
    const agents = list.map(coerce).filter((a): a is MonitoringAgent => a !== null)

    const now = Date.now()
    for (const agent of agents) {
      agent.skippedOccurrences = pruneSkippedOccurrences(agent.skippedOccurrences, now)
    }
    return agents
  } catch {
    return []
  }
}

export function saveAgents(agents: MonitoringAgent[]): void {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const now = Date.now()
  const toSave = agents.map((a) => ({
    ...a,
    executionLog: a.executionLog.slice(-MAX_PERSISTED_LOGS),
    skippedOccurrences: pruneSkippedOccurrences(a.skippedOccurrences, now)
  }))

  writeFileSync(getTasksPath(), JSON.stringify(toSave, null, 2))
}
