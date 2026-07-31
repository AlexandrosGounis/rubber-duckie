import { app, screen } from 'electron'
import { buddy, buddyWidth, runBuddy, topBounds } from './buddy-state'
import { BUDDY_MAX_HEIGHT, BUDDY_MIN_HEIGHT } from './constants'
import { animateBounds, getTweenTarget, progMove } from './tween'

/** Run started: glide to the top of the screen and become the live HUD. */
export function buddyRunStarted(): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  buddy.atTop = true
  runBuddy(`window.__mode('running')`)
  buddy.win.setAlwaysOnTop(true, 'screen-saver')
  buddy.win.setFocusable(false)
  if (!buddy.userMoved) progMove(topBounds(buddy.lastHeight), true)
  buddy.win.showInactive()
}

/** Run over: verdict + next-task input; the buddy becomes focusable again. */
export function buddyRunFinished(ok: boolean, text: string): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  runBuddy(`window.__finish(${ok},${JSON.stringify(text)})`)
  buddy.win.setAlwaysOnTop(true, 'floating')
  buddy.win.setIgnoreMouseEvents(false)
  buddy.win.setFocusable(true)
  try {
    app.focus({ steal: true })
  } catch {
    // best-effort
  }
  buddy.win.show()
  buddy.win.focus()
}

export function setOverlayStatus(text: string): void {
  runBuddy(`window.__status(${JSON.stringify(text)})`)
}

export function setOverlayThought(text: string): void {
  runBuddy(`window.__thought(${JSON.stringify(text)})`)
}

/** Expand the buddy's question block (quick replies + input). */
export function showOverlayQuestion(question: string, options?: string[]): void {
  runBuddy(`window.__ask(${JSON.stringify(question)},${JSON.stringify(options ?? [])})`)
}

/** Collapse the question block back to the compact status bar. */
export function collapseOverlayQuestion(): void {
  runBuddy('window.__collapse()')
}

/** ESC pause: open-ended chat box with a Resume button. */
export function showChatPause(): void {
  runBuddy('window.__pauseChat(true)')
}

export function hideChatPause(): void {
  runBuddy('window.__pauseChat(false)')
}

// Non-focusable while Claude drives — synthetic keystrokes must land in the
// target app; flipped back on for ask_user.
export function setHudFocus(focus: boolean): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  if (focus) {
    buddy.win.setFocusable(true)
    try {
      app.focus({ steal: true })
    } catch {
      // best-effort
    }
    buddy.win.show()
    buddy.win.focus()
    buddy.win.moveTop()
  } else {
    buddy.win.setFocusable(false)
  }
}

/** Kept for the loop's ask_user flow — same focus flip as setHudFocus. */
export function setOverlayInteractive(interactive: boolean): void {
  setHudFocus(interactive)
}

// While an action executes, synthetic clicks passing over the buddy must
// fall through to the app underneath.
export function shieldHud(shield: boolean): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  buddy.win.setIgnoreMouseEvents(shield)
}

// Content-driven size: height grows downward from the top edge, width
// symmetrically around the centre. If a move tween is in flight, aim at ITS
// destination so both merge into one motion.
export function resizeHud(contentHeight: number, contentWidth = 0): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  const h = Math.min(BUDDY_MAX_HEIGHT, Math.max(BUDDY_MIN_HEIGHT, Math.round(contentHeight)))
  buddy.contentNeedW = Number.isFinite(contentWidth) ? Math.round(contentWidth) : 0
  const base = getTweenTarget() ?? buddy.win.getBounds()
  const w = buddyWidth()
  if (Math.abs(h - buddy.lastHeight) < 2 && Math.abs(w - base.width) < 2) return
  buddy.lastHeight = h
  const wa = screen.getDisplayMatching(base).workArea
  const x = Math.max(wa.x, Math.min(Math.round(base.x - (w - base.width) / 2), wa.x + wa.width - w))
  animateBounds({ x, y: base.y, width: w, height: h }, 180)
}
