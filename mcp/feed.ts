// The feed's memory: the current state, which ids are resolved from, and the
// one the model was last told about, which updates are diffed against.
import { appendFileSync } from 'fs'
import type { UIElement, UISnapshot } from './native'
import { buildState, renderFeed, type FeedState } from './state'

let last: FeedState | undefined
let told: FeedState | undefined

/** Makes this the current state without telling the model about it. */
export const remember = (snap: UISnapshot): FeedState => (last = buildState(snap, last))
/** The model asked for something specific; later updates start from here. */
export const markTold = (): void => void (told = last)
export const toldHeader = (): string | undefined => told?.header

export function emit(snap: UISnapshot, forceFull = false): { text: string; kind: string } {
  const out = renderFeed(remember(snap), forceFull ? undefined : told)
  markTold()
  return snap.error ? { ...out, text: `capture error: ${snap.error}\n${out.text}` } : out
}

export const elementById = (id: number): UIElement | undefined => last?.items.get(id)
export const lastState = (): FeedState | undefined => last
export const lastSnapshot = (): UISnapshot | undefined => last?.snap

// One NDJSON line per tool call, so a test run can measure feed size,
// latency and how often the screenshot fallback was needed.
export function logCall(entry: Record<string, unknown>): void {
  const path = process.env.DUCKIE_MCP_LOG
  if (!path) return
  try {
    appendFileSync(path, JSON.stringify({ t: Date.now(), ...entry }) + '\n')
  } catch {
    // diagnostics must never break a tool call
  }
}
