// Element ids that survive across snapshots, and the diff between two states.
import { fit, headerOf, label, outline, toLines, type Item } from './format'
import { isChrome, isText, slim } from './slim'
import type { UIElement, UISnapshot } from './native'

export interface FeedState {
  snap: UISnapshot
  header: string
  items: Map<number, UIElement>
  /** Shared by every state of one app, so an id is never handed out twice. */
  pool: { ids: Map<string, number>; next: number }
}

// Their accessible name falls back to their content, so the name can't be
// part of their identity: typing would turn every edit into remove + add.
const TEXT_ENTRY = new Set(['AXTextField', 'AXTextArea', 'AXComboBox', 'AXSearchField'])
const TABS = new Set(['AXRadioButton', 'AXTab', 'AXMenuBarItem'])

const baseOf = (el: UIElement): string =>
  `${el.role}|${(TEXT_ENTRY.has(el.role ?? '') ? el.placeholder : el.name) ?? ''}`

// Same-named elements ("Close" x3) are told apart by position first, so one
// appearing doesn't shift the ids of the others; the rest pair up in document
// order (a scroll moves everything but keeps the order).
export function buildState(snap: UISnapshot, prev?: FeedState): FeedState {
  const same = prev?.snap.frontmostApp === snap.frontmostApp ? prev : undefined
  const pool = same?.pool ?? { ids: new Map<string, number>(), next: 1 }
  const before = new Map<string, [number, UIElement][]>()
  for (const entry of same?.items ?? []) {
    const base = baseOf(entry[1])
    before.set(base, [...(before.get(base) ?? []), entry])
  }
  const list = slim(snap)
  const taken = new Set<number>()
  const claim = (id: number): number => (taken.add(id), id)
  const assigned = list.map((el) => {
    const hit = before
      .get(baseOf(el))
      ?.find(([id, o]) => !taken.has(id) && o.cx === el.cx && o.cy === el.cy)
    return hit && claim(hit[0])
  })
  const seen = new Map<string, number>()
  const items = new Map<number, UIElement>()
  list.forEach((el, i) => {
    let id = assigned[i]
    if (id == null) {
      const base = baseOf(el)
      const n = seen.get(base) ?? 0
      seen.set(base, n + 1)
      // Not on screen last time: reuse the id it had earlier in the session,
      // so a menu that reopens keeps its ids.
      const old =
        before.get(base)?.find(([o]) => !taken.has(o))?.[0] ?? pool.ids.get(`${base}#${n}`)
      id = claim(old != null && !taken.has(old) ? old : pool.next++)
      pool.ids.set(`${base}#${n}`, id)
    }
    items.set(id, el)
  })
  return { snap, header: headerOf(snap), items, pool }
}

export const itemsOf = (s: FeedState): Item[] => [...s.items].map(([id, el]) => ({ id, el }))

function ranges(ids: number[]): string {
  const out: string[] = []
  const sorted = [...ids].sort((a, b) => a - b)
  for (let i = 0; i < sorted.length; i++) {
    const from = sorted[i]
    while (sorted[i + 1] === sorted[i] + 1) i++
    out.push(from === sorted[i] ? `${from}` : `${from}-${sorted[i]}`)
  }
  return out.length > 8 ? `${ids.length} elements` : out.join(' ')
}

const pageOf = (s: UISnapshot): string => (s.url ?? '').replace(/[?#].*$/, '')

// Moving is not a change: the model never sees positions, and every state
// refreshes them. A new page or a mostly new screen is sent as an outline.
export function renderFeed(
  state: FeedState,
  prev?: FeedState
): { text: string; kind: 'full' | 'diff' | 'same' } {
  const full = { text: outline(state.snap, itemsOf(state)), kind: 'full' as const }
  if (prev?.snap.frontmostApp !== state.snap.frontmostApp) return full
  if (pageOf(prev.snap) !== pageOf(state.snap)) return full
  const all = itemsOf(state).filter(({ el }) => !isChrome(el, state.snap))
  const news = itemsOf(state).filter(({ id, el }) => {
    const old = prev.items.get(id)
    // A bubble or permission prompt in the browser's own UI matters once.
    if (isChrome(el, state.snap))
      return !old && !TABS.has(el.role ?? '') && !/^close\b/i.test(el.name ?? '')
    return !old || label(old) !== label(el)
  })
  if (all.length > 10 && news.length >= all.length * 0.8) return full
  const gone = [...prev.items]
    .filter(([id, el]) => !state.items.has(id) && !isText(el) && !isChrome(el, prev.snap))
    .map(([id]) => id)
  const lines = fit(toLines(news))
  if (gone.length) lines.push(`gone: ${ranges(gone)}`)
  if (prev.header !== state.header) lines.unshift(state.header)
  return lines.length
    ? { text: lines.join('\n'), kind: 'diff' }
    : { text: 'no change', kind: 'same' }
}
