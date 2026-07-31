// The computer-use loop, split into modules: each iteration captures an AX
// snapshot, asks Claude (one long-lived CLI process, stream-json in/out) for
// the next batch of actions, executes them, and repeats until done/fail or
// the iteration cap. This file orchestrates a run and re-exports the API.
import { globalShortcut } from 'electron'
import { COMPUTER_MAX_ITERATIONS } from '../../shared/computer'
import { executeBatch } from './batch'
import { CAPTURE_DEADLINE_MS, CONFIDENCE_MIN, DEFAULT_MODEL, ESCALATE_MODEL } from './constants'
import { ensureCursorShown, preflight } from './control'
import { createRunCtx } from './ctx'
import { discardIfUserIntervened, handlePauses } from './gates'
import { buddyRunFinished, buddyRunStarted, hideOverlay, showOverlay } from './overlay'
import { adoptPrewarm } from './prewarm'
import { buildTurnPrompt, loadUserMemory, updateUserMemory } from './prompt'
import { gateReply, handleFlowAction } from './reply'
import { ClaudeSession } from './session'
import { run } from './state'
import { stickyStatus, stopPhraseRotation } from './status'
import { getTraceFilePath, openTraceFile, trace } from './trace'
import { askDriver, captureTurnSnapshot, pickDriver } from './turn'
import type { Driver, Emit, RunCtx } from './types'
import { oneLine } from './util'
import { enterChatPause, startUserWatcher, stopUserWatcher } from './watchers'

export {
  answerComputerUse,
  ensureCursorShown,
  isComputerUseRunning,
  stopComputerUse
} from './control'
export { prewarmComputerUse } from './prewarm'
export { getTraceFilePath } from './trace'
export { resumeComputerChat } from './watchers'

export async function runComputerUse(
  task: string,
  emit: Emit,
  files: string[] = []
): Promise<void> {
  if (run.running) {
    emit({ type: 'error', message: 'A computer-use run is already in progress.' })
    return
  }
  if (!preflight(emit)) return

  run.running = true
  run.aborted = false
  run.steerQueue = []
  run.lastFrontApp = ''
  run.activeEmit = emit
  const t0 = Date.now()

  const primaryModel = process.env.DUCKIE_COMPUTER_MODEL || DEFAULT_MODEL
  const escalateModel = process.env.DUCKIE_COMPUTER_ESCALATE_MODEL || ESCALATE_MODEL
  const adopted = await adoptPrewarm(primaryModel)
  const primary: Driver = adopted ?? {
    session: new ClaudeSession(primaryModel),
    model: primaryModel,
    briefed: false,
    tasked: false,
    seen: 0
  }
  run.activeSessions = [primary.session]

  const ctx = createRunCtx({ task, files, emit, t0, primaryModel, escalateModel, primary })
  primary.session.onActivity = ctx.onActivity

  openTraceFile()
  emit({ type: 'started', task, maxIterations: COMPUTER_MAX_ITERATIONS })
  trace(
    `run start · task="${oneLine(task, 200)}" · files=${files.length} · model=${primaryModel} (escalate: ${escalateModel}) · maxSteps=${COMPUTER_MAX_ITERATIONS} · captureDeadline=${CAPTURE_DEADLINE_MS}ms · confidenceMin=${CONFIDENCE_MIN}`
  )
  ctx.userMemory = loadUserMemory()
  if (ctx.userMemory) trace(`user memory loaded (${ctx.userMemory.length} chars)`)
  // The buddy becomes the live HUD; the duckie flies out to point at targets.
  buddyRunStarted()
  await showOverlay()
  stickyStatus('Taking the wheel…')
  startUserWatcher()
  run.chatPaused = false
  run.stepsSinceUser = 0
  // ESC = "hold on, let's talk" for the whole run (released in finally).
  try {
    globalShortcut.register('Escape', () => enterChatPause())
  } catch {
    // shortcut taken — ESC pause unavailable this run
  }

  try {
    while (ctx.steps < COMPUTER_MAX_ITERATIONS) {
      if (run.aborted) {
        ctx.finish = 'aborted'
        break
      }
      if (await handlePauses(ctx)) break
      const snap = await captureTurnSnapshot(ctx)
      const n = ctx.turn
      const driver = pickDriver(ctx)
      const prompt = buildTurnPrompt(ctx, driver, snap)
      const reply = await askDriver(ctx, driver, n, prompt)
      if (run.aborted) {
        ctx.finish = 'aborted'
        break
      }
      if (!reply) break
      const gate = gateReply(ctx, reply, n)
      if (gate.kind === 'continue') continue
      if (gate.kind === 'break') break
      const actions = gate.actions
      const first = actions[0]
      if (first.action === 'done' || first.action === 'fail' || first.action === 'ask_user') {
        if ((await handleFlowAction(ctx, first, snap, driver, n)) === 'continue') continue
        break
      }
      const intervened = await discardIfUserIntervened(ctx, n)
      if (intervened === 'continue') continue
      if (intervened === 'break') break
      if (!(await executeBatch(ctx, actions, snap, driver, n))) break
    }
  } catch (err) {
    ctx.finishText = err instanceof Error ? err.message : 'Loop crashed.'
    emit({ type: 'error', message: ctx.finishText })
    ctx.finish = 'error'
  } finally {
    await finishRun(ctx)
  }
}

async function finishRun(ctx: RunCtx): Promise<void> {
  const tf = getTraceFilePath()
  trace(
    `run finished: ${ctx.finish} · steps=${ctx.steps} turns=${ctx.turn} (${ctx.escalateModel}: ${ctx.seniorTurnsTotal}) questions=${ctx.questions} · total ${Math.round((Date.now() - ctx.t0) / 1000)}s (model ${Math.round(ctx.askMsTotal / 1000)}s, avg ${(ctx.askMsTotal / Math.max(ctx.turn, 1) / 1000).toFixed(1)}s/turn)${tf ? ` · log: ${tf}` : ''}`
  )
  try {
    globalShortcut.unregister('Escape')
  } catch {
    // best-effort
  }
  run.chatPaused = false
  stopPhraseRotation()
  stopUserWatcher()
  ensureCursorShown()
  hideOverlay()
  run.running = false
  if (!ctx.finishText) {
    ctx.finishText =
      ctx.finish === 'aborted'
        ? 'Stopped.'
        : ctx.finish === 'max-iterations'
          ? 'I ran out of steps before finishing — ask me to continue or narrow the task.'
          : 'Something went wrong — grab the run log and send it over.'
  }
  // Summary first — the user isn't kept waiting on the memory write.
  buddyRunFinished(ctx.finish === 'done', ctx.finishText)
  ctx.emit({ type: 'finished', reason: ctx.finish, steps: ctx.steps })
  // Fold what the model learned about the user into MEMORY.md — quietly:
  // its tool use must not overwrite the summary card status.
  for (const s of run.activeSessions) s.onActivity = null
  if (ctx.finish === 'done' || ctx.finish === 'failed') {
    await updateUserMemory(ctx.lastDriver.session, ctx.finish)
  }
  for (const s of run.activeSessions) s.kill()
  run.activeSessions = []
  run.activeEmit = null
  run.steerQueue = []
  // traceFile intentionally kept — the buddy's "Copy run log" reads it.
}
