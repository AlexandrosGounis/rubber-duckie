import { mac, type Point } from './native'
import { lastSnapshot } from './feed'
import { sleep } from './settle'
import { openUrl } from './tabs'

export type Button = 'left' | 'right'
export type Direction = 'up' | 'down' | 'left' | 'right'

type At = Partial<Point>

export type Action =
  | (At & { action: 'click'; button?: Button; count?: number })
  | (At & { action: 'move_mouse' })
  | (At & { action: 'drag'; to_x?: number; to_y?: number; hold_ms?: number })
  | (At & { action: 'scroll'; direction: Direction; amount?: number })
  | { action: 'type_text'; text: string }
  | { action: 'press_key'; key: string; modifiers?: string[] }
  | { action: 'activate_app'; name: string }
  | { action: 'wait'; ms?: number }

export interface ActionResult {
  ok: boolean
  result: string
  dirty: boolean
  settleMs: number
}

const TAKEOVER_PX = 12
const MAX_WAIT_MS = 5000
const MAX_HOLD_MS = 10000
const ACTIVATE_SETTLE_MS = 250

let expected: Point | null = null

export function userTookOver(): boolean {
  if (!expected) return false
  const m = mac.getMousePos()
  return Math.hypot(m.x - expected.x, m.y - expected.y) > TAKEOVER_PX
}

export function syncMouse(): void {
  expected = mac.getMousePos()
}

const fail = (result: string): ActionResult => ({ ok: false, result, dirty: false, settleMs: 0 })
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function pointOf(x?: number, y?: number): Point | null {
  if (x == null || y == null) return null
  const snap = lastSnapshot()
  const b = snap?.bounds ?? {
    x: 0,
    y: 0,
    w: snap?.screen.width || 99999,
    h: snap?.screen.height || 99999
  }
  return {
    x: clamp(Math.round(x), b.x, b.x + b.w - 1),
    y: clamp(Math.round(y), b.y, b.y + b.h - 1)
  }
}

async function glide(tx: number, ty: number): Promise<void> {
  const s = mac.getMousePos()
  const dist = Math.hypot(tx - s.x, ty - s.y)
  const steps = dist < 2 ? 0 : Math.round(clamp(dist / 40, 6, 14))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    mac.moveMouse(s.x + (tx - s.x) * e, s.y + (ty - s.y) * e)
    await sleep(6)
  }
  mac.moveMouse(tx, ty)
  expected = { x: tx, y: ty }
}

async function drag(from: Point, to: Point, holdMs: number): Promise<void> {
  await glide(from.x, from.y)
  await sleep(60)
  mac.mouseButton(true)
  try {
    await sleep(holdMs)
    const dist = Math.hypot(to.x - from.x, to.y - from.y)
    const steps = dist < 2 ? 0 : Math.round(clamp(dist / 20, 8, 30))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      mac.dragMouse(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)
      await sleep(12)
    }
    if (steps) await sleep(120)
  } finally {
    mac.mouseButton(false)
  }
  expected = { x: to.x, y: to.y }
}

export async function perform(a: Action): Promise<ActionResult> {
  const requested: string = a.action
  const p = 'x' in a ? pointOf(a.x, a.y) : null
  const at = p ? ` (${p.x},${p.y})` : ''
  switch (a.action) {
    case 'move_mouse': {
      if (!p) return fail('move_mouse needs a target')
      await glide(p.x, p.y)
      return { ok: true, result: `moved${at}`, dirty: false, settleMs: 150 }
    }
    case 'drag': {
      if (!p) return fail('drag needs a start')
      const to = pointOf(a.to_x, a.to_y) ?? p
      const hold = clamp(a.hold_ms ?? (to === p ? 1000 : 150), 0, MAX_HOLD_MS)
      await drag(p, to, hold)
      const what = to === p ? `held ${hold}ms at` : `dragged to (${to.x},${to.y}) from`
      return { ok: true, result: `${what}${at}`, dirty: true, settleMs: 200 }
    }
    case 'click': {
      if (p) {
        await glide(p.x, p.y)
        await sleep(40)
      }
      if (a.count === 2) mac.doubleClick()
      else mac.click(a.button === 'right')
      const kind =
        a.count === 2 ? 'double-clicked' : a.button === 'right' ? 'right-clicked' : 'clicked'
      return { ok: true, result: `${kind}${at}`, dirty: true, settleMs: 200 }
    }
    case 'scroll': {
      if (p) await glide(p.x, p.y)
      const n = clamp(Math.round(a.amount ?? 400), 1, 5000)
      const dy = a.direction === 'up' ? n : a.direction === 'down' ? -n : 0
      const dx = a.direction === 'left' ? n : a.direction === 'right' ? -n : 0
      if (!dx && !dy) return fail('scroll needs direction')
      mac.scroll(dx, dy)
      return { ok: true, result: `scrolled ${a.direction} ${n}px${at}`, dirty: true, settleMs: 200 }
    }
    case 'type_text': {
      if (!a.text) return fail('type_text needs text')
      mac.typeText(a.text)
      return { ok: true, result: `typed ${a.text.length} chars`, dirty: true, settleMs: 150 }
    }
    case 'press_key': {
      if (!a.key) return fail('press_key needs key')
      if (!mac.pressKey(a.key, a.modifiers)) return fail(`unknown key "${a.key}"`)
      const combo = [...(a.modifiers ?? []), a.key].join('+')
      return { ok: true, result: `pressed ${combo}`, dirty: true, settleMs: 150 }
    }
    case 'activate_app': {
      if (!a.name) return fail('activate_app needs name')
      if (/^https?:\/\//i.test(a.name)) {
        await openUrl(a.name)
        return { ok: true, result: 'opened', dirty: true, settleMs: ACTIVATE_SETTLE_MS }
      }
      if (!mac.activateApp(a.name)) return fail(`could not activate "${a.name}"`)
      return { ok: true, result: `activated ${a.name}`, dirty: true, settleMs: ACTIVATE_SETTLE_MS }
    }
    case 'wait': {
      const ms = clamp(a.ms ?? 1000, 0, MAX_WAIT_MS)
      await sleep(ms)
      return { ok: true, result: `waited ${ms}ms`, dirty: false, settleMs: 0 }
    }
    default:
      return fail(`unknown action "${requested}"`)
  }
}
