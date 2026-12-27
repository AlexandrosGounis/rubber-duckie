import { mac, type UIElement, type UISnapshot } from './native'

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const DEADLINE_MS = 3000
const DEADLINE_BROWSER_MS = 6000
const PAGE_WAIT_MS = 3500
const PATIENT = { change: 1200, changeBrowser: 3500, quiet: 1500, typing: 900 }
const LIVE = { change: 500, changeBrowser: 900, quiet: 700, typing: 500 }
let pace = PATIENT
export const setLive = (on: boolean): void => void (pace = on ? LIVE : PATIENT)
const NAVIGATION_WAIT_MS = 1500
const POLL_MS = 100

const BROWSERS =
  /^(safari|(google )?chrome|arc|brave browser|microsoft edge|firefox|opera|vivaldi|dia|comet)$/i
export const isBrowser = (s: UISnapshot): boolean => BROWSERS.test(s.frontmostApp)
export const deadlineFor = (s: UISnapshot): number =>
  isBrowser(s) ? DEADLINE_BROWSER_MS : DEADLINE_MS

export function fpOf(snap: UISnapshot): string {
  let h = 0
  for (const e of snap.elements) {
    const k = `${e.role}|${e.name ?? ''}|${e.value ?? ''}|${e.cx}|${e.cy}|${e.focused ? 1 : 0}`
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0
  }
  return `${snap.frontmostApp}|${snap.url ?? ''}|${snap.elements.length}|${h}`
}

export function stillness(mayNavigate = false): (snap: UISnapshot) => boolean {
  const quiet = mayNavigate ? Math.max(pace.quiet, NAVIGATION_WAIT_MS) : pace.quiet
  let fp = ''
  let since = 0
  return (snap) => {
    const now = fpOf(snap)
    if (now !== fp || snap.loading) since = Date.now()
    fp = now
    return Date.now() - since > quiet
  }
}

export interface Pending {
  dirty: boolean
  before?: UISnapshot
  mayNavigate?: boolean
}

function navigating(snap: UISnapshot, waited: number, { before, mayNavigate }: Pending): boolean {
  if (!isBrowser(snap)) return false
  if (!snap.webEls) return !!snap.url || waited < PAGE_WAIT_MS
  if (before && before.url !== snap.url) return false
  return !!snap.loading || (!!mayNavigate && waited < NAVIGATION_WAIT_MS)
}

export const settleStats = { captures: 0, captureMs: 0 }

function timedCapture(): UISnapshot {
  const t = Date.now()
  const snap = mac.capture()
  settleStats.captures++
  settleStats.captureMs += Date.now() - t
  return snap
}

export async function captureReady(pending: Pending): Promise<UISnapshot> {
  const t0 = Date.now()
  settleStats.captures = 0
  settleStats.captureMs = 0
  const { dirty, before } = pending
  const preFp = before && fpOf(before)
  let snap = timedCapture()
  let prevCount = -1
  let changed = !dirty || !preFp
  for (;;) {
    const elapsed = Date.now() - t0
    if (elapsed >= deadlineFor(snap)) break
    if (!navigating(snap, elapsed, pending)) {
      if (!changed && fpOf(snap) !== preFp) changed = true
      if (!changed && elapsed >= (isBrowser(snap) ? pace.changeBrowser : pace.change))
        changed = true
      if (changed) {
        if (!dirty) break
        const count = snap.elements.length
        if (prevCount >= 0 && Math.abs(count - prevCount) <= Math.max(3, Math.round(count * 0.05)))
          break
        prevCount = count
      }
    }
    await sleep(POLL_MS)
    snap = timedCapture()
  }
  return snap
}

const isField = (e: UIElement): boolean =>
  !!e.focused && /Text(Field|Area)|ComboBox|SearchField/.test(e.role ?? '')

export async function readyForKeys(
  before: UISnapshot | undefined,
  typing: boolean
): Promise<UISnapshot> {
  const t0 = Date.now()
  const preFp = before && fpOf(before)
  let prev = ''
  for (;;) {
    const snap = mac.capture()
    const fp = fpOf(snap)
    const settled = fp !== preFp && fp === prev && (!typing || snap.elements.some(isField))
    if (settled || Date.now() - t0 > pace.typing) return snap
    prev = fp
    await sleep(40)
  }
}

const AUTOCORRECT_MS = 450

export async function autocorrected(): Promise<void> {
  if (mac.capture().elements.some((e) => e.focused && e.role === 'AXTextArea'))
    await sleep(AUTOCORRECT_MS)
}
