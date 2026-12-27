// One warm `claude` process per task. It answers in plain lines, handed over
// the moment each is complete instead of when the whole reply is.
import { spawn, type ChildProcessByStdio } from 'child_process'
import { existsSync } from 'fs'
import { homedir, tmpdir } from 'os'
import { join } from 'path'
import type { Readable, Writable } from 'stream'
import { logCall } from './feed'

const LOCAL_BIN = join(homedir(), '.local/bin/claude')
const FLAGS =
  '-p --strict-mcp-config --input-format stream-json --output-format stream-json ' +
  '--include-partial-messages --verbose --no-session-persistence'

type ClaudeEvent =
  | { type: 'system' | 'assistant' | 'user' }
  | { type: 'stream_event'; event: { delta?: { text?: string } } }
  | {
      type: 'result'
      is_error?: boolean
      result?: string
      total_cost_usd?: number
      usage?: {
        input_tokens?: number
        cache_read_input_tokens?: number
        output_tokens?: number
      }
    }

export class Session {
  private child: ChildProcessByStdio<Writable, Readable, null>
  private buffer = ''
  private line = ''
  private onLine: (line: string) => void = () => {}
  private finish: (error?: string) => void = () => {}
  private sent = 0
  private first = 0
  private firstText = 0
  costUsd = 0

  constructor(model: string, effort: string, system: string) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/.test(k)))
    const args = [...FLAGS.split(' '), '--tools', '', '--model', model, '--effort', effort]
    this.child = spawn(
      existsSync(LOCAL_BIN) ? LOCAL_BIN : 'claude',
      [...args, '--system-prompt', system],
      {
        cwd: tmpdir(),
        env,
        stdio: ['pipe', 'pipe', 'ignore']
      }
    )
    this.child.stdout.setEncoding('utf8').on('data', (d: string) => this.read(d))
    this.child.on('error', (e) => this.finish(e.message))
    this.child.on('close', () => this.finish('claude exited'))
  }

  ask(content: string, onLine: (line: string) => void): Promise<string | undefined> {
    this.onLine = onLine
    this.line = ''
    this.sent = Date.now()
    this.first = this.firstText = 0
    const message = { type: 'user', message: { role: 'user', content } }
    return new Promise((resolve) => {
      this.finish = resolve
      this.child.stdin.write(JSON.stringify(message) + '\n')
    })
  }

  stop(): void {
    this.child.stdin.end()
    this.child.kill()
  }

  private read(data: string): void {
    const events = (this.buffer + data).split('\n')
    this.buffer = events.pop() ?? ''
    for (const raw of events.filter(Boolean)) {
      const e: ClaudeEvent = JSON.parse(raw)
      if (e.type === 'stream_event') this.first ||= Date.now() - this.sent
      if (e.type === 'stream_event' && e.event.delta?.text) this.text(e.event.delta.text)
      if (e.type !== 'result') continue
      this.costUsd = e.total_cost_usd ?? this.costUsd
      const {
        input_tokens: fresh,
        cache_read_input_tokens: cached,
        output_tokens: out
      } = e.usage ?? {}
      const { first, firstText } = this
      logCall({
        tool: 'model',
        ms: Date.now() - this.sent,
        first,
        firstText,
        fresh,
        cached,
        out,
        usd: this.costUsd
      })
      if (this.line.trim()) this.onLine(this.line)
      this.line = ''
      this.finish(e.is_error ? String(e.result) : undefined)
    }
  }

  private text(delta: string): void {
    this.firstText ||= Date.now() - this.sent
    const lines = (this.line + delta).split('\n')
    this.line = lines.pop() ?? ''
    for (const l of lines) if (l.trim()) this.onLine(l)
  }
}
