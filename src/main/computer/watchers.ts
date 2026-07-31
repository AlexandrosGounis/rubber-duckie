import { mac } from './native'
import {
  duckRest,
  hideTarget,
  setOverlayThought,
  setOverlayInteractive,
  showChatPause,
  hideChatPause
} from './overlay'
import { run } from './state'
import { stickyStatus, stopPhraseRotation } from './status'
import { trace } from './trace'
import { sleep } from './util'

// User-takeover watcher: the loop always knows where IT left the cursor, so
// any unexplained pointer movement means the human grabbed the mouse — then
// pause, park the duckie, and resume once they've been idle for a moment.
const USER_MOVE_THRESHOLD_PX = 12
const USER_IDLE_RESUME_MS = 1000
const USER_POLL_MS = 150

let watchTimer: NodeJS.Timeout | null = null

export function isUserActive(): boolean {
  return Date.now() - run.lastUserInputAt < USER_IDLE_RESUME_MS
}

function onUserTakeover(): void {
  run.userTookOver = true
  run.userPausedNow = true
  // Rotation holds until the resume path (waitForUserIdle) brings it back.
  duckRest()
  hideTarget()
  stickyStatus('⏸ You have the wheel — watching…', true)
  setOverlayThought('')
  trace('user grabbed the mouse → paused')
}

export function startUserWatcher(): void {
  stopUserWatcher()
  run.expectedMouse = mac.getMousePos()
  run.lastUserInputAt = 0
  run.userTookOver = false
  run.userPausedNow = false
  run.watcherSuspended = false
  watchTimer = setInterval(() => {
    if (run.executingAction || run.watcherSuspended || run.aborted) return
    const pos = mac.getMousePos()
    if (!run.expectedMouse) {
      run.expectedMouse = pos
      return
    }
    const drift = Math.hypot(pos.x - run.expectedMouse.x, pos.y - run.expectedMouse.y)
    if (drift > USER_MOVE_THRESHOLD_PX) {
      const firstMove = !isUserActive()
      run.lastUserInputAt = Date.now()
      run.expectedMouse = pos
      if (firstMove && !run.userPausedNow) onUserTakeover()
    }
  }, USER_POLL_MS)
}

export function stopUserWatcher(): void {
  if (watchTimer) clearInterval(watchTimer)
  watchTimer = null
  run.userPausedNow = false
  run.watcherSuspended = false
}

/** Block until the user has kept still for USER_IDLE_RESUME_MS, then pick
 *  the run back up from wherever they left the cursor. */
export async function waitForUserIdle(): Promise<void> {
  if (!isUserActive() && !run.userPausedNow) return
  while (!run.aborted && isUserActive()) await sleep(150)
  if (run.aborted) return
  run.userPausedNow = false
  run.stepsSinceUser = 0
  run.expectedMouse = mac.getMousePos()
  stickyStatus('Thanks! Picking it back up…')
  trace('user idle → resuming')
}

// ESC chat-pause: Escape (global, registered only while a run is live)
// pauses indefinitely and opens the buddy's chat box for steering messages.
export function enterChatPause(): void {
  // Ignore while a question is already open (that pause owns the UI).
  if (!run.running || run.chatPaused || run.pendingAnswer) return
  run.chatPaused = true
  run.watcherSuspended = true
  stopPhraseRotation()
  duckRest()
  hideTarget()
  setOverlayThought('')
  setOverlayInteractive(true)
  showChatPause()
  trace('user pressed ESC → chat pause')
}

export function exitChatPause(): void {
  hideChatPause()
  setOverlayInteractive(false)
  run.expectedMouse = mac.getMousePos()
  run.lastUserInputAt = 0
  run.userPausedNow = false
  run.watcherSuspended = false
  run.stepsSinceUser = 0
  stickyStatus('Resuming…')
  trace('chat pause → resume')
}

/** Called from IPC when the user taps Resume in the pause chat box. */
export function resumeComputerChat(): void {
  run.chatPaused = false
}

export async function waitForChatResume(): Promise<void> {
  while (!run.aborted && run.chatPaused) await sleep(150)
}
