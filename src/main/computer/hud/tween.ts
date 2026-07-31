import { buddy } from './buddy-state'

// One JS-driven tween for position AND height: macOS won't animate a size
// change on a non-resizable window, and an overlapping glide + growth must
// merge — the newest target simply takes over mid-flight.
let tweenTimer: NodeJS.Timeout | null = null
let tweenTarget: Electron.Rectangle | null = null

export function getTweenTarget(): Electron.Rectangle | null {
  return tweenTarget
}

export function stopTween(): void {
  if (tweenTimer) clearInterval(tweenTimer)
  tweenTimer = null
  tweenTarget = null
}

export function animateBounds(target: Electron.Rectangle, ms = 220): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  const from = buddy.win.getBounds()
  stopTween()
  tweenTarget = { ...target }
  const t0 = Date.now()
  buddy.lastProgMoveAt = t0
  tweenTimer = setInterval(() => {
    if (!buddy.win || buddy.win.isDestroyed()) {
      stopTween()
      return
    }
    const t = Math.min(1, (Date.now() - t0) / ms)
    const e = 1 - Math.pow(1 - t, 3)
    buddy.lastProgMoveAt = Date.now()
    buddy.win.setBounds({
      x: Math.round(from.x + (target.x - from.x) * e),
      y: Math.round(from.y + (target.y - from.y) * e),
      width: Math.round(from.width + (target.width - from.width) * e),
      height: Math.round(from.height + (target.height - from.height) * e)
    })
    if (t >= 1) stopTween()
  }, 16)
}

export function progMove(bounds: Electron.Rectangle, animate = false): void {
  if (!buddy.win || buddy.win.isDestroyed()) return
  if (animate) {
    animateBounds(bounds)
    return
  }
  stopTween()
  buddy.lastProgMoveAt = Date.now()
  buddy.win.setBounds(bounds)
}
