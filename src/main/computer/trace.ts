import { appendFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { run } from './state'

// DUCKIE_COMPUTER_DEBUG=1 traces each step to stdout (the dev log).
const DEBUG = !!process.env.DUCKIE_COMPUTER_DEBUG
export function dbg(...args: unknown[]): void {
  if (DEBUG) console.log('[computer]', ...args)
}

// Full-fidelity trace per run: appended to userData/computer-logs/run-*.log
// AND streamed to the renderer's copyable diagnostics box.
let traceFile: string | null = null

export function trace(line: string): void {
  const stamped = `[${new Date().toISOString().slice(11, 23)}] ${line}`
  run.activeEmit?.({ type: 'trace', line: stamped })
  if (traceFile) {
    try {
      appendFileSync(traceFile, stamped + '\n')
    } catch {
      // best-effort
    }
  }
  dbg(line)
}

export function openTraceFile(): void {
  try {
    const dir = join(app.getPath('userData'), 'computer-logs')
    mkdirSync(dir, { recursive: true })
    traceFile = join(dir, `run-${new Date().toISOString().replace(/[:.]/g, '-')}.log`)
  } catch {
    traceFile = null
  }
}

/** Path of the most recent run's trace log (for the buddy's copy button). */
export function getTraceFilePath(): string | null {
  return traceFile
}
