// Executes steps and answers with the next piece of the text feed.
import { mac } from './native'
import { syncMouse, userTookOver } from './actions'
import { isDirty, runStep, settleBefore } from './execute'
import { emit, lastSnapshot, logCall, markTold, remember, toldHeader } from './feed'
import { fit, headerOf, outline, toLines } from './format'
import { lookFor } from './look'
import { aiCursor, hidePointer } from './pointer'
import { autocorrected, captureReady, settleStats, type Pending } from './settle'
import { slim } from './slim'
import { itemsOf } from './state'
import { parseSteps } from './steps'

export interface ToolResult {
  [key: string]: unknown
  content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[]
  isError?: boolean
}
export const text = (t: string, isError = false): ToolResult => ({
  content: [{ type: 'text', text: t }],
  isError
})

const EVERYTHING = 40_000
// How long the purple pointer outlives the last action.
const AI_CURSOR_MS = 2500
const NO_AX =
  'Accessibility permission is missing. Grant it to the app that launched this server ' +
  '(System Settings → Privacy & Security → Accessibility), then retry.'
const PAUSED = 'PAUSED: the user took the mouse. Never redo what they did. Screen now:\n'

async function report(pending: Pending, look?: string): Promise<string> {
  const snap = await captureReady(pending)
  if (!look) return emit(snap).text
  remember(snap)
  const hits = await lookFor(look, pending.dirty)
  if (!hits.length) return `no match for "${look}"\n${emit(mac.capture(), true).text}`
  // The url tells the model whether the answer came from the right page.
  const now = headerOf(lastSnapshot()!)
  const known = now === toldHeader()
  markTold()
  return (known ? hits : [now, ...hits]).join('\n')
}

export async function act(script: string, look?: string): Promise<ToolResult> {
  const t0 = Date.now()
  if (!mac.hasAccessibility()) return text(NO_AX, true)
  const steps = parseSteps(script)
  if (typeof steps === 'string') return text(steps, true)
  const messageOnly = steps.every((s) => s.action === 'say' || s.action === 'point')
  hidePointer()
  if (!messageOnly) aiCursor(AI_CURSOR_MS + 10_000)

  let failed = ''
  let paused = false
  let pending: Pending = { dirty: false, before: lastSnapshot() }
  let app = pending.before?.frontmostApp
  for (const [i, s] of steps.entries()) {
    if (!messageOnly && userTookOver()) {
      paused = true
      failed = i ? `stopped before step ${i + 1}\n` : ''
      break
    }
    if (s.action === 'activate_app') app = s.name
    pending = await settleBefore(s, pending)
    const done = await runStep(s, app, pending)
    if (typeof done === 'string') {
      failed = `step ${i + 1} of ${steps.length} failed: ${done}\n`
      break
    }
    // Finding a target settled everything before it.
    if (s.at != null) pending = { dirty: false, before: lastSnapshot() }
    if (isDirty(s)) pending.dirty = true
    if (done.mayNavigate) pending.mayNavigate = true
  }
  if (messageOnly) return text(failed || 'ok', !!failed)
  const actMs = Date.now() - t0
  let body: string
  if (paused) {
    aiCursor(0)
    body = PAUSED + emit(await captureReady({ dirty: false }), true).text
  } else {
    if (!failed && steps.at(-1)?.action === 'type_text') await autocorrected()
    body = await report(pending, failed ? undefined : look)
    aiCursor(AI_CURSOR_MS)
  }
  syncMouse()
  const kind = paused ? 'paused' : look ? 'look' : 'feed'
  const ms = Date.now() - t0
  const cost = { ms, actMs, settleMs: ms - actMs, ...settleStats }
  logCall({ tool: 'act', kind, ...cost, chars: body.length, actions: steps.length })
  return text(failed + body, !!failed && !paused)
}

export async function look(query?: string, app?: string): Promise<ToolResult> {
  const t0 = Date.now()
  if (!mac.hasAccessibility()) return text(NO_AX, true)
  let body: string
  if (app) {
    const snap = mac.captureApp(app)
    if (snap.error) return text(`cannot read "${app}": ${snap.error}`, true)
    // No ids: they only resolve in the frontmost app.
    body = outline(
      snap,
      slim(snap).map((el) => ({ id: 0, el })),
      EVERYTHING
    )
  } else if (query === '*') {
    const state = remember(mac.capture(800))
    markTold()
    body = [state.header, ...fit(toLines(itemsOf(state)), EVERYTHING)].join('\n')
  } else if (query) {
    remember(mac.capture())
    body = (await lookFor(query, false)).join('\n') || `no match for "${query}"`
  } else body = emit(mac.capture(), true).text
  if (!app) syncMouse()
  logCall({ tool: 'look', ms: Date.now() - t0, kind: query ? 'look' : 'full', chars: body.length })
  return text(body)
}
