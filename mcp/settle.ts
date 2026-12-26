import { mac, type UISnapshot } from './native'

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const DEADLINE_MS = 3000
// Chromium/WebKit build AX trees lazily — a half-loaded snapshot costs a
// whole "still loading → wait" model round-trip.
const DEADLINE_BROWSER_MS = 6000
const PAGE_WAIT_MS = 3500
// How long to wait for a reaction that may never come. Live mode can afford
// less: a reply costs it under a second, and it sees late changes next time.
const PATIENT = { change: 1200, changeBrowser: 3500, quiet: 1500, typing: 900 }
const LIVE = { change: 500, changeBrowser: 900, quiet: 700, typing: 500 }
let pace = PATIENT
export const setLive = (on: boolean): void => void (pace = on ? LIVE : PATIENT)
const NAVIGATION_WAIT_MS = 1500
// A capture itself takes 100-300ms, so this is only the pause between two.
const POLL_MS = 100

const BROWSERS =
  /^(safari|(google )?chrome|arc|brave browser|microsoft edge|firefox|opera|vivaldi|dia|comet)$/i
export const isBrowser = (s: UISnapshot): boolean => BROWSERS.test(s.frontmostApp)
export const deadlineFor = (s: UISnapshot): number =>
  isBrowser(s) ? DEADLINE_BROWSER_MS : DEADLINE_MS

// Tells "UI hasn't reacted yet" (still equals its pre-action state) apart
// from "UI is done changing" — element-count stability alone can't.
export function fpOf(snap: UISnapshot): string {
  let h = 0
  for (const e of snap.elements) {
    const k = `${e.role}|${e.name ?? ''}|${e.value ?? ''}|${e.cx}|${e.cy}|${e.focused ? 1 : 0}`
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0
  }
  return `${snap.frontmostApp}|${snap.url ?? ''}|${snap.elements.length}|${h}`
}

/** Says when the screen has been still for so long that more waiting is pointless. */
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

/** What has been done to the UI since the last settled capture. */
export interface Pending {
  dirty: boolean
  /** The screen just before the last step, to tell its effect from no effect. */
  before?: UISnapshot
  /** A link was clicked or Return pressed, so the page may be about to go. */
  mayNavigate?: boolean
}

// For most of a second after a link is clicked the browser shows no sign that
// a page is coming: the old one is still there, settled and "loaded". So give
// the url time to change. Once it has, don't wait for the new page's last ad.
function navigating(snap: UISnapshot, waited: number, { before, mayNavigate }: Pending): boolean {
  if (!isBrowser(snap)) return false
  // No url means no page yet, or a window that has none to show.
  if (!snap.webEls) return !!snap.url || waited < PAGE_WAIT_MS
  if (before && before.url !== snap.url) return false
  return !!snap.loading || (!!mayNavigate && waited < NAVIGATION_WAIT_MS)
}

/** Cost of the last captureReady, for the per-call log. */
export const settleStats = { captures: 0, captureMs: 0 }

function timedCapture(): UISnapshot {
  const t = Date.now()
  const snap = mac.capture()
  settleStats.captures++
  settleStats.captureMs += Date.now() - t
  return snap
}

// Adaptive settle, hard-capped. Keeps polling while a page is in flight, the
// tree still equals its pre-action state (bounded so a genuine no-op can't
// stall), or the element count is moving.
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

const isField = (e: UISnapshot['elements'][number]): boolean =>
  !!e.focused && /Text(Field|Area)|ComboBox|SearchField/.test(e.role ?? '')

// Between two keyboard steps: a shortcut has to open its box, and a box has to
// take in what was typed, before the next key means what it should. Returns as
// soon as the last step shows; text also waits for a field to land in.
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

/** macOS rewrites the last word of native text about 350 ms after it is typed. */
export async function autocorrected(): Promise<void> {
  if (mac.capture().elements.some((e) => e.focused && e.role === 'AXTextArea'))
    await sleep(AUTOCORRECT_MS)
}
