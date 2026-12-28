import { spawn, type ChildProcess } from 'child_process'
import { join } from 'path'
import { BINARIES, type Rect } from './native'

export type Shape = 'arrow' | 'circle'

type Command =
  | (Partial<Rect> & { cmd: 'show'; shape: Shape; text?: string; ms: number })
  | { cmd: 'hide'; marks?: boolean }
  | { cmd: 'cursor'; ms: number }

let child: ChildProcess | null = null
let visible = false

function send(command: Command): boolean {
  if (!child || child.exitCode != null || !child.stdin?.writable) {
    child = spawn(join(BINARIES, 'pointer_overlay'), [], { stdio: ['pipe', 'ignore', 'ignore'] })
    child.on('error', () => (child = null))
    child.stdin?.on('error', () => (child = null))
  }
  return child.stdin?.write(JSON.stringify(command) + '\n') ?? false
}

export function showPointer(
  rect: Rect | null,
  text: string | undefined,
  ms: number,
  shape: Shape = 'arrow'
): boolean {
  visible = true
  aiCursor(0)
  return send({ cmd: 'show', ...rect, shape, text, ms })
}

export function aiCursor(ms: number): void {
  if (process.env.DUCKIE_CURSOR === '0') return
  send({ cmd: 'cursor', ms })
}

export function hideMarks(): void {
  if (visible) send({ cmd: 'hide', marks: true })
}

export function hidePointer(): void {
  if (!visible) return
  visible = false
  send({ cmd: 'hide' })
}
