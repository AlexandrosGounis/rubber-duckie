import { spawn, ChildProcess } from 'child_process'
import { randomUUID } from 'crypto'
import { claudeBin, spawnEnv } from '../claude/bin'
import { CALL_TIMEOUT_MS, DEFAULT_EFFORT } from './constants'
import { dbg } from './trace'

// One short human-readable line per mid-turn tool call, for the HUD status.
function describeToolUse(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>
  const pick = (v: unknown): string => (typeof v === 'string' ? v : '')
  const detail =
    pick(i.command) || pick(i.pattern) || pick(i.file_path) || pick(i.path) || pick(i.query)
  const trimmed = detail.replace(/\s+/g, ' ').trim()
  return trimmed ? `${name}: ${trimmed.slice(0, 70)}` : name
}

// One long-lived `claude -p` process per run, stream-json over stdin/stdout:
// each ask() writes one user message and resolves on the matching result
// line. If the process dies, the next ask() respawns it with --resume — the
// CLI persists the conversation to disk as it goes, so no context is lost.
export class ClaudeSession {
  constructor(private model: string) {}
  private child: ChildProcess | null = null
  private sessionId = randomUUID()
  // True once a result landed — the session exists on disk and --resume is
  // safe; before that a dead process gets a fresh session id instead.
  private established = false
  private buf = ''
  private pending: ((value: string | null) => void) | null = null

  private ensureChild(): boolean {
    if (this.child) return true
    if (!this.established) this.sessionId = randomUUID()
    const args = [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--dangerously-skip-permissions',
      '--model',
      this.model,
      '--effort',
      process.env.DUCKIE_COMPUTER_EFFORT || DEFAULT_EFFORT,
      this.established ? '--resume' : '--session-id',
      this.sessionId
    ]
    let child: ChildProcess
    try {
      child = spawn(claudeBin(), args, {
        cwd: process.env.HOME || process.cwd(),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: spawnEnv()
      })
    } catch {
      return false
    }
    this.child = child
    this.buf = ''
    child.stdout?.on('data', (c) => this.onData(String(c)))
    child.stderr?.on('data', (c) => dbg('claude stderr:', String(c).slice(0, 300)))
    const die = (): void => {
      if (this.child !== child) return
      this.child = null
      this.settle(null)
    }
    child.on('error', die)
    child.on('close', die)
    return true
  }

  // Narrates long mid-turn tool digs in the HUD instead of "thinking…".
  onActivity: ((label: string) => void) | null = null
  private idleTimer: NodeJS.Timeout | null = null

  // The timeout measures SILENCE, not turn duration: every stdout chunk
  // re-arms it, so a tool-heavy turn can run for minutes.
  private armIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
    if (!this.pending) return
    this.idleTimer = setTimeout(() => this.kill(), CALL_TIMEOUT_MS)
  }

  private onData(chunk: string): void {
    this.armIdleTimer()
    this.buf += chunk
    let nl: number
    while ((nl = this.buf.indexOf('\n')) !== -1) {
      const line = this.buf.slice(0, nl).trim()
      this.buf = this.buf.slice(nl + 1)
      if (!line) continue
      let msg: {
        type?: string
        result?: unknown
        message?: { content?: unknown }
      }
      try {
        msg = JSON.parse(line)
      } catch {
        continue
      }
      if (msg.type === 'assistant' && Array.isArray(msg.message?.content)) {
        for (const block of msg.message.content as Array<Record<string, unknown>>) {
          if (block?.type === 'tool_use' && typeof block.name === 'string') {
            this.onActivity?.(describeToolUse(block.name, block.input))
          }
        }
      }
      if (msg.type === 'result') {
        this.established = true
        this.settle(typeof msg.result === 'string' && msg.result ? msg.result : null)
      }
    }
  }

  private settle(value: string | null): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
    const resolve = this.pending
    this.pending = null
    resolve?.(value)
  }

  ask(prompt: string): Promise<string | null> {
    return new Promise((resolve) => {
      if (this.pending) {
        // One turn at a time — a second concurrent ask is a bug upstream.
        resolve(null)
        return
      }
      if (!this.ensureChild() || !this.child?.stdin?.writable) {
        resolve(null)
        return
      }
      this.pending = resolve
      this.armIdleTimer()
      const payload =
        JSON.stringify({
          type: 'user',
          message: { role: 'user', content: [{ type: 'text', text: prompt }] }
        }) + '\n'
      try {
        this.child.stdin.write(payload)
      } catch {
        this.kill()
      }
    })
  }

  kill(): void {
    const child = this.child
    this.child = null
    if (child) {
      try {
        child.kill('SIGKILL')
      } catch {
        // already gone
      }
    }
    this.settle(null)
  }
}
