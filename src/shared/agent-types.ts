import { AgentStatus } from './enums'
import type { Verdict } from './run-report'

export { AgentStatus }

export interface AgentExecutionLog {
  scheduledFor: number
  startedAt: number
  finishedAt?: number
  exitCode?: number | null
  pid?: number
  error?: string
  /**
   * The user message that started this run: the task prompt for scheduled
   * runs, the follow-up text for chat continuations. Shown as the "user"
   * bubble in the chat view. Older entries predate the field — display
   * falls back to enhancedPrompt / agent.prompt.
   */
  prompt?: string
  /** Absolute path to the captured stdout/stderr log file (NDJSON). */
  logPath?: string
  /**
   * git HEAD SHA captured in `cwd` at run start, used to compute the
   * diff Claude produced. Absent when cwd is not a git repo.
   */
  startHeadSha?: string | null
  /**
   * Claude session id for this run. Pre-assigned via `--session-id` so we
   * can later `--resume` the exact conversation. For a continued run this
   * is the parent run's session id (the thread is reused, not forked).
   */
  sessionId?: string
  /** If this run continued an earlier one, the occurrence key it came from. */
  resumedFrom?: number
  /**
   * The brief Claude's pre-flight pass rewrote the user's prompt into.
   * Absent while enhancing or when enhancement failed (raw prompt ran).
   */
  enhancedPrompt?: string | null
  /** Metadata parsed from the stream-json `result` event. */
  costUsd?: number | null
  durationMs?: number | null
  numTurns?: number | null
  toolUses?: number
  model?: string | null
  /**
   * Self-graded 0–10 score from the run's trailing `nous-report` block,
   * stamped once when the run finishes. `null` means the run finished but
   * no score could be parsed; `undefined` means not yet stamped.
   */
  score?: number | null
  verdict?: Verdict | null
}

export interface MonitoringAgent {
  id: string
  title: string
  prompt: string
  cwd: string
  /**
   * The task's persistent Claude session. Pinned via `--session-id` on the
   * first run; every later run and chat message resumes it via `--resume`,
   * so the whole task is one continuous conversation — resumable from the
   * app or from a terminal (`claude --resume <id>`). Null until first run.
   */
  sessionId?: string | null
  /** CLI model alias (`--model`); null runs the CLI default. */
  model?: string | null
  /** CLI effort level (`--effort`); null runs the CLI default. */
  effort?: string | null
  status: AgentStatus
  intervalMs: number
  createdAt: number
  lastRunAt: number | null
  executionLog: AgentExecutionLog[]
  errorCount: number
  maxConsecutiveErrors: number
  scheduledTime: number | null
  startTimestamp: number
  finalTimestamp: number | null
  skippedOccurrences: number[]
  scheduleDays: number[]
  oneShot: boolean
}
