import { spawn, ChildProcess } from 'child_process'
import { existsSync, mkdirSync, openSync, closeSync } from 'fs'
import { dirname } from 'path'
import { claudeBin, spawnEnv } from './bin'

/**
 * Every spawn pins a model: without --model the CLI falls through to the
 * account default (currently the Fable tier), which burns the tightest
 * allowance. Opus is the workhorse with the most usage headroom.
 */
export const DEFAULT_CLAUDE_MODEL = 'opus'

export interface SpawnClaudeOptions {
  prompt: string
  cwd: string
  /**
   * Absolute path to the file that captures stdout + stderr. The file is
   * opened (or appended to) and its fd is handed to the child as stdout
   * and stderr. We close our copy of the fd immediately — the child keeps
   * writing even after the parent exits, which is the point.
   */
  logPath: string
  /**
   * Pre-assigned session id (a UUID). Passed as `--session-id` for a fresh
   * run so we always know the id without parsing. Mutually exclusive with
   * `resumeSessionId`.
   */
  sessionId?: string
  /**
   * When set, resume this existing session via `--resume` instead of
   * starting a new one. Used by "Continue working".
   */
  resumeSessionId?: string
  /** CLI model alias (`--model`); omitted falls back to DEFAULT_CLAUDE_MODEL. */
  model?: string | null
  /** CLI effort level (`--effort`); omitted runs the CLI default. */
  effort?: string | null
  onExit?: (exitCode: number | null) => void
}

export interface SpawnClaudeResult {
  pid: number | null
  startedAt: number
}

/**
 * In-flight children, kept alive at module scope so neither the
 * ChildProcess object nor its `.on('exit')` listener gets garbage-collected
 * before the OS process actually terminates.
 *
 * With `detached + stdio:[...,fd,fd] + unref()` the parent holds almost
 * nothing keeping the ChildProcess alive — V8 has been observed to reap it
 * mid-flight, and the exit listener never fires. Holding an explicit
 * reference here is the canonical workaround.
 */
const inflight = new Set<ChildProcess>()

/**
 * Spawn `claude -p <prompt>` detached so the run survives app quit.
 *
 * Output goes to `logPath` via a raw file descriptor — the child writes
 * directly to disk regardless of whether the Electron parent is still
 * alive, so we can show captured output in the UI for both in-flight runs
 * and runs that finished while the app was closed.
 */
export function spawnClaude(opts: SpawnClaudeOptions): SpawnClaudeResult {
  // Session ids always originate from randomUUID() or the CLI itself — a
  // malformed one means corrupted state, and failing loudly here beats a
  // confusing `claude --resume` error buried in the run log.
  if (opts.resumeSessionId && !/^[0-9a-f-]{36}$/i.test(opts.resumeSessionId)) {
    throw new Error(`Invalid session id: ${opts.resumeSessionId}`)
  }

  const cwd = opts.cwd && existsSync(opts.cwd) ? opts.cwd : process.env.HOME || process.cwd()

  const logDir = dirname(opts.logPath)
  if (!existsSync(logDir)) mkdirSync(logDir, { recursive: true })

  const fd = openSync(opts.logPath, 'a')

  // stream-json + --verbose gives newline-delimited events as the run
  // proceeds (so the log tails live) plus a terminal `result` event with
  // session id, cost, duration, and the final text.
  // --include-partial-messages adds token-level stream_event deltas to the
  // same log, which is what lets the chat view render text as Claude types
  // it rather than one block at a time.
  //
  // Scheduled runs are headless — nobody is around to answer permission
  // prompts, so permissions are bypassed entirely.
  const args = [
    '-p',
    opts.prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--dangerously-skip-permissions'
  ]
  if (opts.resumeSessionId) {
    args.push('--resume', opts.resumeSessionId)
  } else if (opts.sessionId) {
    args.push('--session-id', opts.sessionId)
  }
  args.push('--model', opts.model || DEFAULT_CLAUDE_MODEL)
  if (opts.effort) args.push('--effort', opts.effort)

  const child = spawn(claudeBin(), args, {
    cwd,
    detached: true,
    stdio: ['ignore', fd, fd],
    windowsHide: true,
    env: spawnEnv()
  })

  // The child has its own copy of the fd — drop ours so the parent doesn't
  // hold the file open.
  try {
    closeSync(fd)
  } catch {
    // Best-effort
  }

  inflight.add(child)
  const finish = (code: number | null): void => {
    if (!inflight.has(child)) return
    inflight.delete(child)
    opts.onExit?.(code)
  }

  child.on('exit', (code) => finish(code))
  child.on('error', () => finish(null))

  child.unref()

  return { pid: child.pid ?? null, startedAt: Date.now() }
}

/** Diagnostic. */
export function inflightCount(): number {
  return inflight.size
}
