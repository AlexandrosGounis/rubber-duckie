import { ACTIVATE_SETTLE_MS, SLOW_TURN_MS } from './constants'
import { mac, type UISnapshot } from './native'
import { ClaudeSession } from './session'
import { captureReady, fpOf, SELF_APPS } from './snapshot'
import { run } from './state'
import { trace } from './trace'
import type { Driver, RunCtx } from './types'
import { oneLine, sleep } from './util'

export async function captureTurnSnapshot(ctx: RunCtx): Promise<UISnapshot> {
  const tCap = Date.now()
  const wasDirty = ctx.uiDirty
  let snap = await captureReady(ctx.uiDirty, ctx.lastFp || undefined)
  ctx.uiDirty = false
  // Focus drift: if OUR OWN window is somehow frontmost mid-run, put the app
  // we were driving back in front ourselves and re-look — never spend a
  // ~10s model turn on "refocusing Safari".
  if (
    SELF_APPS.has((snap.frontmostApp || '').toLowerCase()) &&
    run.lastFrontApp &&
    run.lastFrontApp !== 'unknown' &&
    !SELF_APPS.has(run.lastFrontApp.toLowerCase())
  ) {
    trace(`focus drift: ${snap.frontmostApp} frontmost → reactivating ${run.lastFrontApp}`)
    mac.activateApp(run.lastFrontApp)
    await sleep(ACTIVATE_SETTLE_MS)
    snap = await captureReady(true)
  }
  run.lastFrontApp = snap.frontmostApp
  // Next turn's captureReady waits until the executed actions have visibly
  // moved the tree off this fingerprint.
  ctx.lastFp = fpOf(snap)
  ctx.turn++
  const n = ctx.turn
  ctx.emit({ type: 'iteration', n, app: snap.frontmostApp, elementCount: snap.elements.length })
  trace(
    `turn ${n} capture ${Date.now() - tCap}ms${wasDirty ? ' (stability poll)' : ''} · app=${snap.frontmostApp} · els=${snap.elements.length} (web=${snap.webEls ?? 0}) · url=${snap.url ?? '-'}`
  )
  return snap
}

// Which seat drives this turn. The senior seat spawns on first use.
export function pickDriver(ctx: RunCtx): Driver {
  if (ctx.seniorTurnsLeft > 0 && !ctx.senior) {
    ctx.senior = {
      session: new ClaudeSession(ctx.escalateModel),
      model: ctx.escalateModel,
      briefed: false,
      tasked: false,
      seen: 0
    }
    ctx.senior.session.onActivity = ctx.onActivity
    run.activeSessions.push(ctx.senior.session)
  }
  const driver = ctx.seniorTurnsLeft > 0 && ctx.senior ? ctx.senior : ctx.primary
  ctx.lastDriver = driver
  if (driver !== ctx.primary) ctx.seniorTurnsTotal++
  return driver
}

export async function askDriver(
  ctx: RunCtx,
  driver: Driver,
  n: number,
  prompt: string
): Promise<string | null> {
  ctx.emit({ type: 'thinking', n })
  const tAsk = Date.now()
  let reply = await driver.session.ask(prompt)
  // One retry on a dead/timed-out turn — a single flake shouldn't kill a
  // long run; ask() respawns the process (resuming the session) itself.
  if (!reply && !run.aborted) reply = await driver.session.ask(prompt)
  const askMs = Date.now() - tAsk
  ctx.askMsTotal += askMs
  // A primary turn dragging way past normal is itself a struggle signal.
  if (driver === ctx.primary && askMs > SLOW_TURN_MS) {
    ctx.escalate(`slow turn (${Math.round(askMs / 1000)}s)`)
  }
  if (run.aborted) return null
  if (!reply) {
    trace(`turn ${n} ${driver.model} ${askMs}ms · NO REPLY (after retry)`)
    ctx.emit({ type: 'error', message: `No reply from Claude on step ${n}.` })
    ctx.finish = 'error'
    return null
  }
  trace(`turn ${n} ${driver.model} ${askMs}ms · reply: ${oneLine(reply)}`)
  return reply
}
