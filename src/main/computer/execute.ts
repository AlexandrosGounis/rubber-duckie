import type { ComputerAction } from '../../shared/computer'
import { mac, type UISnapshot } from './native'
import { showTarget, hideTarget, duckPoint, pulseCursor } from './overlay'
import { run } from './state'
import { SETTLE_MS, MAX_WAIT_MS } from './constants'
import { num, clamp, sleep } from './util'
import { describe } from './parse'

// The cursor flies to the element's CENTER, but the duckie parks beside its
// LEFT EDGE — smallest snapshot element containing the click point tells us
// where that edge is; falls back to the click point itself.
function targetLeftEdge(snap: UISnapshot, x: number, y: number): number {
  let edge: number | null = null
  let bestArea = Infinity
  for (const el of snap.elements) {
    if (!el.w || !el.h) continue
    const left = el.cx - el.w / 2
    const top = el.cy - el.h / 2
    if (x >= left && x <= left + el.w && y >= top && y <= top + el.h) {
      const area = el.w * el.h
      if (area < bestArea) {
        bestArea = area
        edge = left
      }
    }
  }
  return edge ?? x
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

// Glide the real cursor along an eased path instead of warping; awaited
// sleeps keep the main process responsive between micro-steps.
async function smoothMoveTo(tx: number, ty: number): Promise<void> {
  const start = mac.getMousePos()
  const sx = start.x
  const sy = start.y
  const dist = Math.hypot(tx - sx, ty - sy)
  if (dist < 2) {
    mac.moveMouse(tx, ty)
    return
  }
  const steps = Math.round(clamp(dist / 16, 12, 32))
  for (let i = 1; i <= steps; i++) {
    if (run.aborted) break
    const t = easeInOut(i / steps)
    mac.moveMouse(sx + (tx - sx) * t, sy + (ty - sy) * t)
    await sleep(7)
  }
  mac.moveMouse(tx, ty)
}

export async function execute(
  a: ComputerAction,
  snap: UISnapshot
): Promise<{ ok: boolean; result: string }> {
  // Clamp to the union of all displays (secondary displays can sit at
  // negative coordinates), falling back to the main screen.
  const bx = snap.bounds?.x ?? 0
  const by = snap.bounds?.y ?? 0
  const bw = snap.bounds?.w ?? snap.screen.width ?? 99999
  const bh = snap.bounds?.h ?? snap.screen.height ?? 99999
  const px = (v?: number): number | undefined => (v == null ? undefined : clamp(v, bx, bx + bw - 1))
  const py = (v?: number): number | undefined => (v == null ? undefined : clamp(v, by, by + bh - 1))

  const x = px(num(a.x, a.cx))
  const y = py(num(a.y, a.cy))

  switch (a.action) {
    case 'move_mouse': {
      if (x == null || y == null) return { ok: false, result: 'move_mouse needs x,y' }
      showTarget(x, y)
      duckPoint(targetLeftEdge(snap, x, y), y)
      await smoothMoveTo(x, y)
      hideTarget()
      return { ok: true, result: `moved to (${x}, ${y})` }
    }
    case 'click':
    case 'right_click': {
      const right = a.action === 'right_click' || a.button === 'right'
      if (x != null && y != null) {
        showTarget(x, y)
        duckPoint(targetLeftEdge(snap, x, y), y)
        await smoothMoveTo(x, y)
        pulseCursor(x, y)
        await sleep(70)
        hideTarget()
      }
      // An abort mid-glide must not still fire the click.
      if (run.aborted) return { ok: false, result: 'aborted' }
      // Click at the current cursor spot — we've already glided there.
      mac.click(undefined, undefined, right)
      return {
        ok: true,
        result: `${right ? 'right-' : ''}clicked${x != null ? ` (${x}, ${y})` : ''}`
      }
    }
    case 'double_click': {
      if (x != null && y != null) {
        showTarget(x, y)
        duckPoint(targetLeftEdge(snap, x, y), y)
        await smoothMoveTo(x, y)
        pulseCursor(x, y)
        await sleep(70)
        hideTarget()
      }
      if (run.aborted) return { ok: false, result: 'aborted' }
      mac.doubleClick(undefined, undefined)
      return { ok: true, result: `double-clicked${x != null ? ` (${x}, ${y})` : ''}` }
    }
    case 'type_text': {
      if (!a.text) return { ok: false, result: 'type_text needs text' }
      mac.typeText(a.text)
      return { ok: true, result: `typed ${a.text.length} chars` }
    }
    case 'press_key': {
      if (!a.key) return { ok: false, result: 'press_key needs key' }
      const ok = mac.pressKey(a.key, a.modifiers)
      return { ok, result: ok ? `pressed ${describe(a)}` : `unknown key "${a.key}"` }
    }
    case 'scroll': {
      mac.scroll(num(a.dx) ?? 0, num(a.dy) ?? 0)
      return { ok: true, result: `scrolled (${a.dx ?? 0}, ${a.dy ?? 0})` }
    }
    case 'activate_app': {
      if (!a.name) return { ok: false, result: 'activate_app needs name' }
      const ok = mac.activateApp(a.name)
      return { ok, result: ok ? `activated ${a.name}` : `could not activate ${a.name}` }
    }
    case 'wait': {
      await sleep(clamp(num(a.ms) ?? SETTLE_MS, 0, MAX_WAIT_MS))
      return { ok: true, result: `waited` }
    }
    default:
      return { ok: false, result: `unknown action "${a.action}"` }
  }
}
