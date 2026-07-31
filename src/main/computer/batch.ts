import { COMPUTER_MAX_ITERATIONS, type ComputerAction } from '../../shared/computer'
import {
  ACTIVATE_SETTLE_MS,
  BATCH_FOCUS_GAP_MS,
  BATCH_GAP_MS,
  NAV_SETTLE_MS,
  SETTLE_MS,
  TYPE_SETTLE_MS
} from './constants'
import { execute } from './execute'
import { mac, type UISnapshot } from './native'
import { setOverlayThought, shieldHud } from './overlay'
import { describe } from './parse'
import { run } from './state'
import { trace } from './trace'
import type { Driver, RunCtx } from './types'
import { num, oneLine, sleep } from './util'
import { isUserActive } from './watchers'

/** Execute a batch of actions in order. Returns false when the run aborted. */
export async function executeBatch(
  ctx: RunCtx,
  actions: ComputerAction[],
  snap: UISnapshot,
  driver: Driver,
  n: number
): Promise<boolean> {
  const results: string[] = []
  let batchNote = ''
  let batchOk = true
  let lastExecuted: ComputerAction | null = null
  // While synthetic input is in flight the HUD ignores mouse events, so a
  // click that happens to land on it falls through to the app beneath.
  shieldHud(true)
  try {
    for (let ai = 0; ai < actions.length; ai++) {
      const action = actions[ai]
      if (run.aborted) break
      if (action.action === 'done' || action.action === 'fail' || action.action === 'ask_user') {
        batchNote = ` — your "${action.action}" was IGNORED: send it alone, after the next snapshot has shown you the outcome.`
        break
      }
      if (ctx.steps >= COMPUTER_MAX_ITERATIONS) break
      // Mid-batch takeover: the user grabbed the mouse or hit ESC.
      if (isUserActive() || run.chatPaused) {
        batchNote = ' — PAUSED mid-batch: the user stepped in; remaining actions skipped.'
        trace(`turn ${n} batch interrupted at [${ai + 1}/${actions.length}] — user active`)
        break
      }

      const detail = describe(action)
      ctx.emit({
        type: 'action',
        n,
        thought: ai === 0 ? action.thought : undefined,
        action: action.action,
        detail
      })
      if (ai === 0 && action.thought) setOverlayThought(action.thought)

      ctx.steps++
      run.stepsSinceUser++
      const tExec = Date.now()
      run.executingAction = true
      const { ok, result } = await execute(action, snap)
      run.expectedMouse = mac.getMousePos()
      run.executingAction = false
      lastExecuted = action
      trace(
        `turn ${n} exec[${ai + 1}/${actions.length}] ${action.action} ${ok ? '✓' : '✗'} ${result} (${Date.now() - tExec}ms)`
      )

      // Consecutive-repeat guard: warn the moment the model re-issues the
      // exact same action, before it can spiral (Cmd+T … Cmd+T …).
      const sig = JSON.stringify([
        action.action,
        num(action.x, action.cx),
        num(action.y, action.cy),
        action.key,
        action.modifiers,
        action.text,
        action.name
      ])
      ctx.sigRepeats = sig === ctx.lastSig ? ctx.sigRepeats + 1 : 0
      ctx.lastSig = sig
      let entry = `${ok ? '✓' : '✗'} ${result}`
      if (ctx.sigRepeats >= 1) {
        entry += ` — WARNING: you have issued this exact action ${ctx.sigRepeats + 1} times in a row. Repeating it will not help. If you are waiting on a slow page, use "wait"; otherwise pick a different element or strategy.`
      }
      results.push(entry)
      if (ctx.sigRepeats >= 1) trace(`turn ${n} REPEAT x${ctx.sigRepeats + 1}: ${action.action}`)
      // A spiral (same exact action three times) is beyond a warning.
      if (ctx.sigRepeats >= 2) ctx.escalate(`repeated ${action.action} x${ctx.sigRepeats + 1}`)
      ctx.emit({ type: 'executed', n, ok, result })
      ctx.stepLog.push(
        `- step ${ctx.steps} (${driver.model}): ${detail} → ${ok ? '✓' : `✗ ${oneLine(result, 80)}`}`
      )

      if (!ok) {
        batchOk = false
        const remaining = actions.length - 1 - ai
        if (remaining > 0) {
          batchNote = ` — the remaining ${remaining} batched action(s) were SKIPPED.`
        }
        break
      }
      // Breather between chained actions; focus-moving actions get a longer
      // one so the OS delivers focus before the next synthetic event.
      if (ai < actions.length - 1) {
        const focusy =
          action.action === 'click' ||
          action.action === 'double_click' ||
          action.action === 'press_key' ||
          action.action === 'activate_app'
        await sleep(focusy ? BATCH_FOCUS_GAP_MS : BATCH_GAP_MS)
      }
    }
  } finally {
    shieldHud(false)
  }

  if (run.aborted) {
    ctx.finish = 'aborted'
    return false
  }

  ctx.lastResult =
    (results.length <= 1
      ? (results[0] ?? '')
      : results.map((r, i) => `${i + 1}) ${r}`).join('  ')) + batchNote
  // This seat has now seen everything up to and including its own batch.
  driver.seen = ctx.stepLog.length
  if (lastExecuted) {
    // Struggle signal: consecutive turns whose batch ended in a failure.
    ctx.failStreak = batchOk ? 0 : ctx.failStreak + 1
    if (ctx.failStreak >= 2) ctx.escalate(`${ctx.failStreak} failed turns in a row`)
    // A clean senior turn pays down the escalation; enough in a row hand
    // the wheel back to the primary seat.
    if (driver !== ctx.primary && batchOk && ctx.seniorTurnsLeft > 0) {
      ctx.seniorTurnsLeft--
      if (ctx.seniorTurnsLeft === 0) trace(`de-escalate → ${ctx.primaryModel}`)
    }
  }

  // Short head start before the next capture — captureReady() does the real
  // adaptive waiting when the UI was mutated.
  const la = lastExecuted
  const settleMs = !la
    ? 0
    : la.action === 'wait'
      ? 0
      : la.action === 'activate_app'
        ? ACTIVATE_SETTLE_MS
        : la.action === 'move_mouse'
          ? 100
          : la.action === 'type_text'
            ? TYPE_SETTLE_MS
            : la.action === 'click' ||
                la.action === 'double_click' ||
                (la.action === 'press_key' && la.key === 'return')
              ? NAV_SETTLE_MS
              : SETTLE_MS
  // Clicks, key presses, and app switches can keep repainting after the
  // settle — have the next capture poll for stability.
  ctx.uiDirty =
    !!la &&
    (la.action === 'click' ||
      la.action === 'double_click' ||
      la.action === 'press_key' ||
      la.action === 'activate_app')
  await sleep(settleMs)
  return true
}
