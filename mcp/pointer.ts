// On-screen guidance drawn by the native `pointer_overlay` helper: a red
// arrow with a label next to an element, a caption with no target, and a
// purple pointer while the agent is the one moving the mouse. The helper is spawned on
// first use and dies with this process (it exits when its stdin closes).
import { spawn, type ChildProcess } from 'child_process'
import { join } from 'path'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const HELPER =
  process.env.DUCKIE_POINTER || join(__dirname, '../../native/build/Release/pointer_overlay')

let child: ChildProcess | null = null
let visible = false

function send(msg: object): boolean {
  if (!child || child.exitCode != null || !child.stdin?.writable) {
    child = spawn(HELPER, [], { stdio: ['pipe', 'ignore', 'ignore'] })
    child.on('error', () => (child = null))
    child.stdin?.on('error', () => (child = null))
  }
  return child.stdin?.write(JSON.stringify(msg) + '\n') ?? false
}

export function showPointer(rect: Rect | null, text: string | undefined, ms: number): boolean {
  visible = true
  aiCursor(0)
  return send({ cmd: 'show', ...rect, text, ms })
}

// Each call extends the purple pointer; it reverts by itself when the calls
// stop, so a crashed or idle agent never leaves the cursor changed.
export function aiCursor(ms: number): void {
  if (process.env.DUCKIE_CURSOR === '0') return
  send({ cmd: 'cursor', ms })
}

export function hidePointer(): void {
  if (!visible) return
  visible = false
  send({ cmd: 'hide' })
}
