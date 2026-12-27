// Element ids that survive across snapshots, and the diff between two states.
import { fit, headerOf, label, outline, toLines, type Item } from './format'
import { isChrome, isText, slim } from './slim'
import type { UIElement, UISnapshot } from './native'

export interface FeedState {
  snap: UISnapshot
  header: string
  items: Map<number, UIElement>
  pool: { ids: Map<string, number>; next: number }
}

const TEXT_ENTRY = new Set(['AXTextField', 'AXTextArea', 'AXComboBox', 'AXSearchField'])
const TABS = new Set(['AXRadioButton', 'AXTab', 'AXMenuBarItem'])

const baseOf = (el: UIElement): string =>
  `${el.role}|${(TEXT_ENTRY.has(el.role ?? '') ? el.placeholder : el.name) ?? ''}`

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

export interface Feed {
  text: string
  kind: 'full' | 'diff' | 'same'
}

export function renderFeed(state: FeedState, prev?: FeedState): Feed {
  const full: Feed = { text: outline(state.snap, itemsOf(state)), kind: 'full' }
  if (prev?.snap.frontmostApp !== state.snap.frontmostApp) return full
  if (pageOf(prev.snap) !== pageOf(state.snap)) return full
  const all = itemsOf(state).filter(({ el }) => !isChrome(el, state.snap))
  const news = itemsOf(state).filter(({ id, el }) => {
    const old = prev.items.get(id)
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
