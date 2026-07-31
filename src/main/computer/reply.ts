import { COMPUTER_MAX_QUESTIONS, type ComputerAction } from '../../shared/computer'
import {
  ACTIVATE_SETTLE_MS,
  CONFIDENCE_MIN,
  MAX_CONFIDENCE_NUDGES,
  MAX_PARSE_NUDGES
} from './constants'
import { waitForUserAnswer } from './control'
import { mac, type UISnapshot } from './native'
import {
  duckRest,
  hideTarget,
  setOverlayThought,
  setOverlayInteractive,
  showOverlayQuestion,
  collapseOverlayQuestion
} from './overlay'
import { describe, extractJson, normalizeActions } from './parse'
import { run } from './state'
import { stickyStatus, stopPhraseRotation } from './status'
import { trace } from './trace'
import type { Driver, RunCtx } from './types'
import { oneLine, sleep } from './util'

export type Gate =
  | { kind: 'continue' }
  | { kind: 'break' }
  | { kind: 'actions'; actions: ComputerAction[] }

/** Parse the reply and apply the parse-nudge and confidence gates. */
export function gateReply(ctx: RunCtx, reply: string, n: number): Gate {
  const raw = extractJson(reply)
  // Account/API-level errors (spend limits, overload) come back as plain
  // text that will never parse into actions — stop and show the real message.
  if (!raw && /spend limit|usage limit|rate limit|overloaded|credit balance/i.test(reply)) {
    ctx.finishText = oneLine(reply, 200)
    trace(`turn ${n} API-level error → stopping: ${ctx.finishText}`)
    ctx.emit({ type: 'error', message: ctx.finishText })
    ctx.finish = 'error'
    return { kind: 'break' }
  }
  const actions = normalizeActions(raw)
  const confidence = typeof raw?.confidence === 'number' ? raw.confidence : undefined
  if (!actions) {
    trace(`turn ${n} UNPARSEABLE reply → nudge ${ctx.parseNudges + 1}/${MAX_PARSE_NUDGES}`)
    if (++ctx.parseNudges <= MAX_PARSE_NUDGES) {
      // One free retry on the same seat (usually a formatting slip);
      // repeated garbage hands the wheel to the senior seat.
      if (ctx.parseNudges >= 2) ctx.escalate('unparseable replies')
      ctx.lastResult =
        'The previous reply could not be parsed. Reply with EXACTLY one minified JSON object {"thought":"...","confidence":0.0-1.0,"actions":[...]} and nothing else — no prose, no code fences.'
      return { kind: 'continue' }
    }
    ctx.emit({ type: 'error', message: `Could not parse an action on step ${n}.` })
    ctx.finish = 'error'
    return { kind: 'break' }
  }

  // Confidence gate: an unsure model must ask, not guess. Applies to
  // everything except ask_user itself (asking IS the low-confidence move).
  // Capped so a stubbornly-unsure model can't stall; the retry goes to the
  // senior seat.
  if (
    confidence != null &&
    confidence < CONFIDENCE_MIN &&
    actions[0].action !== 'ask_user' &&
    ctx.confNudges < MAX_CONFIDENCE_NUDGES
  ) {
    ctx.confNudges++
    ctx.escalate(`low confidence ${confidence}`)
    trace(
      `turn ${n} LOW CONFIDENCE ${confidence} < ${CONFIDENCE_MIN} on [${actions.map((a) => a.action).join(', ')}] → refused, nudged to ask_user (${ctx.confNudges}/${MAX_CONFIDENCE_NUDGES})`
    )
    ctx.emit({
      type: 'executed',
      n,
      ok: false,
      result: `Confidence ${confidence} too low — asking Claude to consult you instead of guessing.`
    })
    ctx.lastResult = `REFUSED: the previous reply reported confidence ${confidence}, below the ${CONFIDENCE_MIN} bar for acting. Do NOT guess and do NOT just bump the number. Either ask_user with a SPECIFIC question (what you see, what you need to know, offer options), or send a batch you are genuinely confident in.`
    return { kind: 'continue' }
  }
  ctx.confNudges = 0
  return { kind: 'actions', actions }
}

/** done / fail / ask_user — flow control, honored only as 1-action replies. */
export async function handleFlowAction(
  ctx: RunCtx,
  first: ComputerAction,
  snap: UISnapshot,
  driver: Driver,
  n: number
): Promise<'continue' | 'break'> {
  const detail = describe(first)
  ctx.emit({ type: 'action', n, thought: first.thought, action: first.action, detail })
  if (first.thought) setOverlayThought(first.thought)
  trace(`turn ${n} ${first.action}: ${oneLine(detail, 300)}`)

  if (first.action === 'done') {
    // First done is challenged: models sometimes declare victory with work
    // still pending ("done — now creating the file"). One cheap
    // verification turn beats a silently incomplete run.
    if (ctx.doneNudges < 1) {
      ctx.doneNudges++
      trace(`turn ${n} DONE intercepted → verification nudge`)
      ctx.emit({
        type: 'executed',
        n,
        ok: false,
        result: 'Double-checking every deliverable is really done…'
      })
      ctx.lastResult = `HOLD ON — done is not accepted yet. Re-read the GOAL and check EVERY deliverable against the CURRENT state: files must already exist with the right content (verify with your tools — ls, cat), results must already be shown or reported. Nothing may be "about to happen". If something is missing, DO it now. Only reply done again once everything is verifiably complete.`
      return 'continue'
    }
    ctx.finishText = first.summary ?? 'Task complete.'
    ctx.emit({ type: 'done', summary: ctx.finishText })
    ctx.finish = 'done'
    return 'break'
  }

  if (first.action === 'fail') {
    // First fail is intercepted: the senior seat gets the wheel and the run
    // must consult the user before it is allowed to give up.
    if (ctx.failNudges < 1) {
      ctx.failNudges++
      ctx.escalate('tried to give up')
      trace(`turn ${n} FAIL intercepted → nudged to ask_user`)
      ctx.emit({
        type: 'executed',
        n,
        ok: false,
        result: 'Claude wanted to give up — asking it to consult you first.'
      })
      ctx.lastResult = `REJECTED: the previous reply tried to give up ("${first.reason ?? 'no reason'}"). Do NOT stop — the user can help. Use ask_user: describe exactly what is blocking you, what you already tried, and ask how they want to proceed (offer options such as retry, a different site/app, or abort).`
      return 'continue'
    }
    ctx.finishText = first.reason ?? 'Stuck.'
    ctx.emit({ type: 'failed', reason: ctx.finishText })
    ctx.finish = 'failed'
    return 'break'
  }

  // ask_user: pause, surface the question in the HUD, wait for a reply,
  // then resume. Does NOT consume the action budget.
  ctx.questions++
  if (ctx.questions > COMPUTER_MAX_QUESTIONS) {
    ctx.emit({ type: 'failed', reason: 'Too many questions in one run.' })
    ctx.finish = 'failed'
    return 'break'
  }
  const question =
    typeof first.question === 'string' && first.question.trim()
      ? first.question.trim()
      : 'I need your input to continue.'
  const options = Array.isArray(first.options)
    ? first.options.filter((o) => typeof o === 'string').slice(0, 5)
    : undefined
  const prevApp = snap.frontmostApp
  // The duckie comes home and the HUD takes keyboard focus so the user can
  // reply; the takeover watcher sleeps — moving the mouse is expected.
  run.watcherSuspended = true
  duckRest()
  hideTarget()
  stopPhraseRotation()
  setOverlayThought('')
  setOverlayInteractive(true)
  showOverlayQuestion(question, options)
  ctx.emit({ type: 'ask', n, question, options })
  trace(`turn ${n} ask_user: "${question}"${options ? ` options=[${options.join(' | ')}]` : ''}`)
  const answer = await waitForUserAnswer()
  collapseOverlayQuestion()
  setOverlayInteractive(false)
  if (run.aborted || answer == null) {
    ctx.finish = 'aborted'
    return 'break'
  }
  ctx.emit({ type: 'answer', n, answer })
  trace(`turn ${n} answer: "${answer}"`)
  run.stepsSinceUser = 0
  ctx.stepLog.push(`- asked the user: "${question}" → they replied: "${answer}"`)
  driver.seen = ctx.stepLog.length
  ctx.lastResult = `You paused to ask the user: "${question}" — they replied: "${answer}". Continue the task accordingly.`
  // Return control: fresh watcher baseline (their answering moves must not
  // read as a takeover) and restore the target app.
  run.expectedMouse = mac.getMousePos()
  run.lastUserInputAt = 0
  run.userTookOver = false
  run.userPausedNow = false
  run.watcherSuspended = false
  stickyStatus('Resuming…')
  if (prevApp && prevApp !== 'unknown') {
    mac.activateApp(prevApp)
    await sleep(ACTIVATE_SETTLE_MS)
    ctx.uiDirty = true
  }
  return 'continue'
}
