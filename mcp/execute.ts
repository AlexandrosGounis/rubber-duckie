// Runs one step: finds its target, checks the right app is in front, acts.
import { perform, type Action } from './actions'
import { showMessage } from './message'
import { mac } from './native'
import { captureReady, readyForKeys, sleep, type Pending } from './settle'
import { isMessage, type Step } from './steps'
import { center, resolve } from './targets'

const KEYBOARD = new Set(['type_text', 'press_key'])
const sameApp = (a: string, b: string): boolean => {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x === y || x.includes(y) || y.includes(x)
}

// Input lands in whatever app is in front. If that is not the app the
// model last saw or just activated (the user switched, a dialog stole focus,
// activation is still in flight), typing would hit the wrong window.
export async function focusIs(app: string): Promise<boolean> {
  for (let i = 0; i < 6; i++) {
    const front = mac.frontmostApp()
    // Empty means the probe failed; don't block on a guess.
    if (!front || sameApp(front, app)) return true
    await sleep(150)
  }
  // The probe reads window order, so an app with no window looks absent.
  // The slower capture is authoritative.
  return sameApp(mac.capture(10, 2).frontmostApp, app)
}

// What must have happened on screen before this step makes sense, and the
// picture its own effect will be judged against. Steps with a target settle
// while finding it.
export async function settleBefore(s: Step, pending: Pending): Promise<Pending> {
  if (!pending.dirty || !isDirty(s) || s.at != null || s.chained) return pending
  const { before, mayNavigate } = pending
  if (!KEYBOARD.has(s.action)) return { ...pending, before: mac.capture() }
  const typing = s.action === 'type_text'
  const ready = mayNavigate ? await captureReady(pending) : await readyForKeys(before, typing)
  return { dirty: true, before: ready }
}

/** Runs one step; a string is the reason it failed. */
export async function runStep(
  s: Step,
  pending: Pending
): Promise<string | { mayNavigate: boolean }> {
  const at = s.at == null ? null : await resolve(s.at, pending)
  if (typeof at === 'string') return at
  if (isMessage(s))
    return (
      showMessage(at, s.text, s.action === 'circle' ? 'circle' : 'arrow') ?? { mayNavigate: false }
    )
  const to = s.to == null ? null : await resolve(s.to, { dirty: false })
  if (typeof to === 'string') return to
  const from = at ? center(at) : {}
  const drop = to ? { to_x: center(to).x, to_y: center(to).y } : {}
  const r = await perform({ ...s, action: s.action as Action['action'], ...from, ...drop })
  await sleep(r.settleMs)
  if (!r.ok) return r.result
  return { mayNavigate: s.key === 'return' || (s.action === 'click' && !!at?.link) }
}

export const isDirty = (s: Step): boolean =>
  !isMessage(s) && !['wait', 'move_mouse'].includes(s.action)
