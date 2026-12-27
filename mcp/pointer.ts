// On-screen guidance drawn by the native `pointer_overlay` helper: a red
// circle or a pointing duck with a label on an element, a caption with no target, and a
// purple pointer while the agent is the one moving the mouse. The helper is spawned on
// first use. When this process ends it goes too, once its last message is gone.
import { spawn, type ChildProcess } from 'child_process'
import { join } from 'path'
import type { Rect } from './native'

export type Shape = 'arrow' | 'circle'

type Command =
  | (Partial<Rect> & { cmd: 'show'; shape: Shape; text?: string; ms: number })
  | { cmd: 'hide'; marks?: boolean }
  | { cmd: 'cursor'; ms: number }

const HELPER =
  process.env.DUCKIE_POINTER || join(__dirname, '../../native/build/Release/pointer_overlay')

let child: ChildProcess | null = null
let visible = false

function send(command: Command): boolean {
  if (!child || child.exitCode != null || !child.stdin?.writable) {
    child = spawn(HELPER, [], { stdio: ['pipe', 'ignore', 'ignore'] })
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
