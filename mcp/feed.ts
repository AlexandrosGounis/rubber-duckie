// The feed's memory: the current state, which ids are resolved from, and the
// one the model was last told about, which updates are diffed against.
import { appendFileSync } from 'fs'
import type { UIElement, UISnapshot } from './native'
import { buildState, renderFeed, type Feed, type FeedState } from './state'

let last: FeedState | undefined
let told: FeedState | undefined

export const remember = (snap: UISnapshot): FeedState => (last = buildState(snap, last))
export const markTold = (): void => void (told = last)
export const toldHeader = (): string | undefined => told?.header

export function emit(snap: UISnapshot, forceFull = false): Feed {
  const out = renderFeed(remember(snap), forceFull ? undefined : told)
  markTold()
  return snap.error ? { ...out, text: `capture error: ${snap.error}\n${out.text}` } : out
}

export const elementById = (id: number): UIElement | undefined => last?.items.get(id)
export const lastState = (): FeedState | undefined => last
export const lastSnapshot = (): UISnapshot | undefined => last?.snap

type LogEntry = { ms: number } & (
  | {
      tool: 'act'
      kind: 'paused' | 'look' | 'feed'
      actMs: number
      settleMs: number
      captures: number
      captureMs: number
      chars: number
      actions: number
    }
  | { tool: 'look'; kind: 'look' | 'full'; chars: number }
  | { tool: 'screenshot'; kind: 'image'; bytes: number }
  | { tool: 'see'; looks: string[]; chars: number }
  | { tool: 'step'; line: string; queued: number; error: string | null }
  | {
      tool: 'model'
      first: number
      firstText: number
      fresh?: number
      cached?: number
      out?: number
      usd: number
    }
)

export function logCall(entry: LogEntry): void {
  const path = process.env.DUCKIE_MCP_LOG
  if (!path) return
  try {
    appendFileSync(path, JSON.stringify({ t: Date.now(), ...entry }) + '\n')
  } catch {
    return
  }
}
