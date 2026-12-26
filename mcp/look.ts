// Answers a question about the screen without sending the screen.
import { lastState, remember } from './feed'
import { PROSE, toLines, type Item, type Line } from './format'
import { mac, type UISnapshot } from './native'
import { deadlineFor, sleep, stillness } from './settle'
import { isChrome, slim } from './slim'

const MAX_CHARS = 4000
const SHORT = 30
const WINDOW = 240

// Long prose is cut around the match, not at its start.
function around(text: string, words: string[]): string {
  if (text.length <= WINDOW) return text
  const at = Math.max(0, ...words.map((w) => text.toLowerCase().indexOf(w)))
  const from = Math.max(0, Math.min(at - WINDOW / 2, text.length - WINDOW))
  return `${from ? '…' : ''}${text.slice(from, from + WINDOW)}…`
}

function linesOf(snap: UISnapshot): Line[] {
  // Only on-screen elements have ids; the rest are clicked by their text.
  const ids = new Map<string, number>()
  for (const [id, el] of lastState()?.items ?? []) ids.set(`${el.role}|${el.cx}|${el.cy}`, id)
  const items: Item[] = slim(snap).map((el) => ({
    id: ids.get(`${el.role}|${el.cx}|${el.cy}`) ?? 0,
    el
  }))
  return toLines(items, 1000)
}

// "£56.88" or "In stock" means little alone: say which item it belongs to.
function inContext(lines: Line[], at: number): string {
  const { text, rank } = lines[at]
  if (rank !== PROSE || text.length >= SHORT) return text
  const owner = lines.slice(Math.max(0, at - 4), at).findLast((l) => l.rank !== PROSE)
  return owner ? `${owner.text}: ${text}` : text
}

export function search(snap: UISnapshot, query: string): string[] {
  const parts = query.toLowerCase().split('|')
  const wanted = parts.map((s) => s.trim()).filter(Boolean)
  const all = linesOf(snap)
  const page = all.filter((l) => !isChrome(l.els[0], snap))
  const find = (lines: Line[]): string[] =>
    lines.flatMap((l, i) =>
      wanted.some((w) => l.text.toLowerCase().includes(w))
        ? around(inContext(lines, i), wanted)
        : []
    )
  // The browser's address bar and tab titles would match most searches.
  const onPage = find(page)
  const hits = [...new Set(onPage.length ? onPage : find(all))]
  let used = 0
  const out = hits.filter((h) => (used += h.length) <= MAX_CHARS)
  if (out.length < hits.length) out.push(`(${hits.length - out.length} more matches)`)
  // Gaps in a numbered list look like missing data and get asked for again.
  else if (out.length > 5) out.push(`(all ${out.length} matches on the whole page)`)
  return out
}

const FILLED_MS = 600
const FILL_MAX_MS = 2500

// Whole document, on screen or not. Keeps trying while a page fills in: on a
// new page the first match is rarely the last, and coming back costs a reply.
export async function lookFor(query: string, wait: boolean, filling = false): Promise<string[]> {
  const t0 = Date.now()
  let first = 0
  let seen = ''
  let since = 0
  const still = stillness()
  for (;;) {
    const snap = mac.captureAll()
    const hits = search(snap, query)
    const now = Date.now()
    if (hits.join() !== seen) since = now
    seen = hits.join()
    if (hits.length) first ||= now
    const filled = !filling || now - since > FILLED_MS || now - first > FILL_MAX_MS
    if (!wait || (hits.length && filled) || still(snap) || now - t0 > deadlineFor(snap)) return hits
    await sleep(200)
    remember(mac.capture())
  }
}
