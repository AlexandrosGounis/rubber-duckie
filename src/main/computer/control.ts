import { mac } from './native'
import { buddyRunFinished } from './overlay'
import { run } from './state'
import { trace } from './trace'
import type { Emit } from './types'

export function isComputerUseRunning(): boolean {
  return run.running
}

/**
 * Called from IPC when the user types into the HUD. Resolves a pending
 * ask_user question when one is open; otherwise queues the text as mid-run
 * steering for the next prompt.
 */
export function answerComputerUse(answer: string): void {
  const resolve = run.pendingAnswer
  if (resolve) {
    run.pendingAnswer = null
    resolve(answer)
    return
  }
  const text = (answer ?? '').trim()
  if (!text || !run.running) return
  run.steerQueue.push(text)
  run.stepsSinceUser = 0
  run.activeEmit?.({ type: 'answer', n: 0, answer: text })
  trace(`mid-run steer: "${text}"`)
  // A message during an ESC pause IS the resume — no Resume tap needed.
  if (run.chatPaused) {
    run.chatPaused = false
    trace('steer during chat pause → auto-resume')
  }
  // The HUD stole focus while the user typed — hand it back to the app
  // Claude is driving so in-flight synthetic input keeps landing there.
  if (run.lastFrontApp && run.lastFrontApp !== 'unknown') mac.activateApp(run.lastFrontApp)
}

export function waitForUserAnswer(): Promise<string | null> {
  return new Promise((resolve) => {
    run.pendingAnswer = resolve
  })
}

// Hiding the real cursor never stuck (any manual move brought it back,
// leaving two cursors) — safety net for app-quit in case an older run left
// the OS-level hide asserted.
export function ensureCursorShown(): void {
  try {
    mac.showCursor()
  } catch {
    // best-effort
  }
}

export function stopComputerUse(): void {
  run.aborted = true
  // Unblock a pending question so the loop can wind down.
  if (run.pendingAnswer) {
    const resolve = run.pendingAnswer
    run.pendingAnswer = null
    resolve(null)
  }
  for (const s of run.activeSessions) s.kill()
}

/** Preflight guards: native addon present + Accessibility granted. */
export function preflight(emit: Emit): boolean {
  if (!mac.available()) {
    emit({ type: 'error', message: 'Native input addon unavailable (macOS only).' })
    emit({ type: 'finished', reason: 'error', steps: 0 })
    buddyRunFinished(false, 'The native input addon is unavailable (macOS only).')
    return false
  }
  if (!mac.hasAccessibility()) {
    mac.promptAccessibility()
    emit({
      type: 'error',
      message:
        'Accessibility permission required. Grant it in System Settings → Privacy & Security → Accessibility, then try again.'
    })
    emit({ type: 'finished', reason: 'no-permission', steps: 0 })
    buddyRunFinished(
      false,
      'I need the Accessibility permission first — enable this app in System Settings → Privacy & Security → Accessibility, then ask me again.'
    )
    return false
  }
  return true
}
