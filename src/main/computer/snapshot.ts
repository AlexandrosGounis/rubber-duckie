import { app } from 'electron'
import { mac, type UISnapshot } from './native'
import { run } from './state'
import { sleep } from './util'
import {
  CAPTURE_DEADLINE_MS,
  CAPTURE_DEADLINE_BROWSER_MS,
  CHANGE_WAIT_MS,
  CHANGE_WAIT_BROWSER_MS,
  CAPTURE_POLL_MS
} from './constants'

// Our own process names — a snapshot of our own HUD is never useful to the
// model, so the host resolves that focus drift itself.
export const SELF_APPS = new Set(['electron', 'purpleshell', 'nous'])
try {
  SELF_APPS.add(app.getName().toLowerCase())
} catch {
  // pre-ready — the static names cover dev and prod
}

const BROWSERS = new Set([
  'safari',
  'google chrome',
  'chrome',
  'arc',
  'brave browser',
  'microsoft edge',
  'firefox',
  'opera',
  'vivaldi',
  'dia',
  'comet'
])

// Structural fingerprint: tells "page hasn't reacted to the action yet"
// (tree still equals its pre-action state) apart from "page is done
// changing" — element-count stability alone can't, which used to hand the
// model a stale snapshot and burn a round-trip on "still loading — wait".
export function fpOf(snap: UISnapshot): string {
  let h = 0
  for (const e of snap.elements) {
    const k = `${e.role}|${e.name ?? ''}|${e.value ?? ''}|${e.cx}|${e.cy}|${e.focused ? 1 : 0}`
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0
  }
  return `${snap.frontmostApp}|${snap.url ?? ''}|${snap.elements.length}|${h}`
}

// Adaptive settle, hard-capped (3s apps / 6s browsers). Keeps polling while:
// a browser page in flight has zero web elements (lazy AX build), the tree
// still equals its pre-action fingerprint (bounded by CHANGE_WAIT so a
// genuine no-op can't stall), or the element count is still moving. Past the
// deadline Claude sees whatever is there — shortcuts over completeness.
export async function captureReady(expectChange: boolean, preFp?: string): Promise<UISnapshot> {
  const t0 = Date.now()
  let snap = mac.capture()
  let prevCount = -1
  let changed = !expectChange || !preFp
  while (!run.aborted) {
    const isBrowser = BROWSERS.has((snap.frontmostApp || '').toLowerCase())
    if (Date.now() - t0 >= (isBrowser ? CAPTURE_DEADLINE_BROWSER_MS : CAPTURE_DEADLINE_MS)) break
    // "Browser looks empty" only means "still loading" when a URL is in
    // flight — a blank/start page has nothing to wait for.
    const browserEmpty = isBrowser && (snap.webEls ?? 0) === 0 && !!snap.url
    if (!browserEmpty) {
      if (!changed && fpOf(snap) !== preFp) changed = true
      if (!changed && Date.now() - t0 >= (isBrowser ? CHANGE_WAIT_BROWSER_MS : CHANGE_WAIT_MS)) {
        changed = true
      }
      if (changed) {
        if (!expectChange) break
        const count = snap.elements.length
        if (
          prevCount >= 0 &&
          Math.abs(count - prevCount) <= Math.max(3, Math.round(count * 0.05))
        ) {
          break
        }
        prevCount = count
      }
    }
    await sleep(CAPTURE_POLL_MS)
    snap = mac.capture()
  }
  return snap
}

// Slim copy for the model — every token is paid for on every turn. Kept:
// what's needed to pick and aim an action. Stripped: w/h, subrole, bounds,
// inert elements, and exact duplicates from nested AX trees (~30-50% off).
export function slimSnapshot(snap: UISnapshot): Record<string, unknown> {
  const seen = new Set<string>()
  const els: Record<string, unknown>[] = []
  for (const el of snap.elements) {
    const name = el.name ?? ''
    const value = el.value ?? ''
    const placeholder = el.placeholder ?? ''
    if (!name && !value && !placeholder && !el.focused) continue
    const key = `${el.role}|${name}|${value}|${el.cx}|${el.cy}`
    if (seen.has(key)) continue
    seen.add(key)
    // "AXButton" → "Button": the AX prefix is pure noise to the model.
    const o: Record<string, unknown> = {
      role: (el.role ?? '').replace(/^AX/, ''),
      cx: el.cx,
      cy: el.cy
    }
    if (name) o.name = name
    if (value) o.value = value
    if (placeholder) o.placeholder = placeholder
    if (el.disabled) o.disabled = true
    if (el.focused) o.focused = true
    if (el.selected) o.selected = true
    els.push(o)
  }
  // No mouse position: the model aims with absolute element coordinates.
  return {
    screen: snap.screen,
    frontmostApp: snap.frontmostApp,
    window: snap.window,
    url: snap.url,
    webEls: snap.webEls,
    elements: els
  }
}
