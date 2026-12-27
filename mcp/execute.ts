// Runs one step: finds its target, checks the right app is in front, acts.
import { perform } from './actions'
import { showMessage } from './message'
import { mac } from './native'
import { captureReady, readyForKeys, sleep, type Pending } from './settle'
import { isMessage, targetOf, type Step } from './steps'
import { center, resolve } from './targets'

const KEYBOARD = new Set<Step['action']>(['type_text', 'press_key'])
const sameApp = (a: string, b: string): boolean => {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x === y || x.includes(y) || y.includes(x)
}

export async function focusIs(app: string): Promise<boolean> {
  for (let i = 0; i < 6; i++) {
    const front = mac.frontmostApp()
    if (!front || sameApp(front, app)) return true
    await sleep(150)
  }
  return sameApp(mac.capture(10, 2).frontmostApp, app)
}

export async function settleBefore(s: Step, pending: Pending): Promise<Pending> {
  const chained = s.action === 'press_key' && s.chained
  if (!pending.dirty || !isDirty(s) || targetOf(s) != null || chained) return pending
  const { before, mayNavigate } = pending
  if (!KEYBOARD.has(s.action)) return { ...pending, before: mac.capture() }
  const typing = s.action === 'type_text'
  const ready = mayNavigate ? await captureReady(pending) : await readyForKeys(before, typing)
  return { dirty: true, before: ready }
}

export async function runStep(
  s: Step,
  pending: Pending
): Promise<string | { mayNavigate: boolean }> {
  const target = targetOf(s)
  const at = target == null ? null : await resolve(target, pending)
  if (typeof at === 'string') return at
  if (isMessage(s))
    return (
      showMessage(at, s.text, s.action === 'circle' ? 'circle' : 'arrow') ?? { mayNavigate: false }
    )
  const end = s.action === 'drag' ? s.to : undefined
  const to = end == null ? null : await resolve(end, { dirty: false })
  if (typeof to === 'string') return to
  const from = at ? center(at) : {}
  const drop = to ? { to_x: center(to).x, to_y: center(to).y } : {}
  const r = await perform({ ...s, ...from, ...drop })
  await sleep(r.settleMs)
  if (!r.ok) return r.result
  const submitted = s.action === 'press_key' && s.key === 'return'
  return { mayNavigate: submitted || (s.action === 'click' && !!at?.link) }
}

export const isDirty = (s: Step): boolean =>
  !isMessage(s) && s.action !== 'wait' && s.action !== 'move_mouse'
