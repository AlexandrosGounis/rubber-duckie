// Turns a step's target (id, visible text or "x,y") into an element or point.
import { elementById, remember } from './feed'
import { mac, type UIElement, type UISnapshot } from './native'
import { captureReady, deadlineFor, stillness, sleep, type Pending } from './settle'
import { isChrome, isText, slim } from './slim'
import type { Rect } from './pointer'

export type Target = Rect & { link?: boolean }

const flat = (s?: string): string => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
const rectOf = (e: UIElement): Target => ({
  x: e.cx - e.w / 2,
  y: e.cy - e.h / 2,
  w: e.w,
  h: e.h,
  link: e.role === 'AXLink'
})
export const center = (r: Rect): { x: number; y: number } => ({
  x: r.x + r.w / 2,
  y: r.y + r.h / 2
})

// Best tier wins: whole label before part of one, controls before plain text,
// page content before the browser's own toolbar. Two equals are a question
// for the model, never a guess.
export function matchText(els: UIElement[], text: string, snap: UISnapshot): UIElement[] {
  const q = flat(text)
  const tiers: UIElement[][] = Array.from({ length: 8 }, () => [])
  for (const el of els) {
    const names = [el.name, el.placeholder].map(flat)
    const exact = names.includes(q)
    if (!exact && !names.some((n) => n.includes(q))) continue
    tiers[(exact ? 0 : 4) + (isText(el) ? 2 : 0) + (isChrome(el, snap) ? 1 : 0)].push(el)
  }
  const best = tiers.find((t) => t.length) ?? []
  // "Privacy policy" and "Privacy Policy" can sit side by side in a footer.
  const cased = best.filter((el) => el.name === text)
  return cased.length ? cased : best
}

function pick(snap: UISnapshot, text: string): UIElement | string | undefined {
  const items = [...remember(snap).items]
  const hits = matchText(
    items.map(([, el]) => el),
    text,
    snap
  )
  if (hits.length < 2) return hits[0]
  const ids = items.filter(([, el]) => hits.includes(el)).map(([id, el]) => `${id} ${el.name}`)
  return `"${text}" matches ${hits.length} elements, use an id: ${ids.slice(0, 8).join(', ')}`
}

// Waits for the text to appear, then looks for it further down the document
// and scrolls it into view.
async function byText(text: string, pending: Pending): Promise<Target | string> {
  const still = stillness(pending.mayNavigate)
  const t0 = Date.now()
  let snap = await captureReady(pending)
  let hidden = false
  for (let scrolled = false; ; snap = mac.capture()) {
    const hit = pick(snap, text)
    if (typeof hit === 'string') return hit
    if (hit) return rectOf(hit)
    if (!scrolled) {
      const all = mac.captureAll()
      const off = matchText(slim(all), text, all).filter((e) => e.off)
      hidden = off.length > 0
      if (hidden && mac.scrollTo(off[0])) {
        scrolled = true
        await sleep(400)
        continue
      }
    }
    if (hidden) return `"${text}" is out of view and would not scroll into it; scroll there first`
    if (still(snap) || Date.now() - t0 > deadlineFor(snap))
      return `nothing on screen says "${text}"`
    await sleep(150)
  }
}

export async function resolve(target: string, pending: Pending): Promise<Target | string> {
  const xy = /^(-?\d+)\s*,\s*(-?\d+)$/.exec(target)
  if (xy) return { x: Number(xy[1]), y: Number(xy[2]), w: 0, h: 0 }
  if (!/^\d+$/.test(target)) return byText(target, pending)
  // An earlier step may have scrolled or moved things since the last state.
  if (pending.dirty) remember(await captureReady(pending))
  const el = elementById(Number(target))
  return el ? rectOf(el) : `no element ${target} on screen now`
}
