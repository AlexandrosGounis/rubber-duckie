import { COMPUTER_CHECKIN_STEPS } from '../../shared/computer'
import { waitForUserAnswer } from './control'
import { mac } from './native'
import {
  duckRest,
  hideTarget,
  setOverlayThought,
  setOverlayInteractive,
  showOverlayQuestion,
  collapseOverlayQuestion
} from './overlay'
import { run } from './state'
import { stickyStatus, stopPhraseRotation } from './status'
import { trace } from './trace'
import type { RunCtx } from './types'
import { exitChatPause, isUserActive, waitForChatResume, waitForUserIdle } from './watchers'

/** Pre-turn gates: ESC chat pause, user takeover, unattended check-in.
 *  Returns true when the run should stop. */
export async function handlePauses(ctx: RunCtx): Promise<boolean> {
  // ESC pause: hold until the user taps Resume, then hand the model
  // whatever they said (queued as MID-RUN MESSAGES) + a fresh look.
  if (run.chatPaused) {
    await waitForChatResume()
    if (run.aborted) {
      ctx.finish = 'aborted'
      return true
    }
    exitChatPause()
    run.userTookOver = false
    ctx.uiDirty = true
    ctx.lastResult =
      (ctx.lastResult ? ctx.lastResult + ' — ' : '') +
      'PAUSED (the user pressed ESC to talk to you): read any MID-RUN MESSAGES above, and note they may have changed things manually — the snapshot below is the NEW current state.'
  }

  // If the user has the wheel, hold here until they've been idle, then tell
  // the model the world may have changed under it.
  if (isUserActive() || run.userPausedNow) {
    await waitForUserIdle()
    if (run.aborted) {
      ctx.finish = 'aborted'
      return true
    }
    if (run.userTookOver) {
      run.userTookOver = false
      ctx.uiDirty = true
      ctx.lastResult =
        (ctx.lastResult ? ctx.lastResult + ' — ' : '') +
        'PAUSED: the user took manual control (mouse/keyboard) and may have changed things. The snapshot below is the NEW current state — continue from it and never redo what they already did.'
    }
  }

  // Check-in gate: after N unattended steps, ask before carrying on. Any
  // user contact resets the counter — only long hands-off stretches fire it.
  if (run.stepsSinceUser >= COMPUTER_CHECKIN_STEPS) {
    run.watcherSuspended = true
    stopPhraseRotation()
    duckRest()
    hideTarget()
    setOverlayThought('')
    setOverlayInteractive(true)
    const checkQ = `${ctx.steps} steps in — keep going?`
    showOverlayQuestion(checkQ, ['Keep going', 'Stop'])
    ctx.emit({ type: 'ask', n: ctx.turn, question: checkQ, options: ['Keep going', 'Stop'] })
    trace(`check-in at ${ctx.steps} steps (${run.stepsSinceUser} unattended)`)
    const checkAns = await waitForUserAnswer()
    collapseOverlayQuestion()
    setOverlayInteractive(false)
    if (run.aborted || checkAns == null || /^stop\b/i.test(checkAns.trim())) {
      ctx.finish = 'aborted'
      ctx.finishText = 'Stopped at your check-in.'
      return true
    }
    ctx.emit({ type: 'answer', n: ctx.turn, answer: checkAns })
    trace(`check-in answer: "${checkAns}"`)
    run.stepsSinceUser = 0
    // Anything beyond a plain yes is steering — pass it along.
    if (!/^keep going$/i.test(checkAns.trim())) run.steerQueue.push(checkAns)
    ctx.lastResult += ' — [check-in: the user said to continue]'
    run.expectedMouse = mac.getMousePos()
    run.lastUserInputAt = 0
    run.userTookOver = false
    run.userPausedNow = false
    run.watcherSuspended = false
    stickyStatus('Resuming…')
    ctx.uiDirty = true
  }
  return false
}

/** The model decided from a snapshot that predates any user fiddling — if
 *  they intervened while it was thinking, discard the reply and re-look. */
export async function discardIfUserIntervened(
  ctx: RunCtx,
  n: number
): Promise<'ok' | 'continue' | 'break'> {
  if (!(run.userTookOver || isUserActive() || run.chatPaused)) return 'ok'
  trace(`turn ${n} reply discarded — user intervened while thinking`)
  ctx.emit({
    type: 'executed',
    n,
    ok: false,
    result: 'You took over — I skipped my planned actions and will re-read the screen.'
  })
  if (run.chatPaused) {
    await waitForChatResume()
    if (!run.aborted) exitChatPause()
  }
  await waitForUserIdle()
  if (run.aborted) {
    ctx.finish = 'aborted'
    return 'break'
  }
  run.userTookOver = false
  ctx.uiDirty = true
  ctx.lastResult =
    'PAUSED: the user intervened (took the mouse and/or paused to chat) while you were thinking, so your last actions were NOT executed. Read any MID-RUN MESSAGES and re-read the fresh snapshot — continue from the current state and never redo what the user already did.'
  return 'continue'
}
