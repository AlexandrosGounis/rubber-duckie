// Pure rendering: elements → the shortest lines the model can still act on.
import { isChrome, isText, sameRow } from './slim'
import type { UIElement, UISnapshot } from './native'

export interface Item {
  id: number
  el: UIElement
}

const MAX_LABEL = 80
const MAX_TEXT = 140
// A page of short rows without markers must not become one endless line.
const MAX_RUN = 240
// About 700 tokens, half of one 1366x768 screenshot.
const MAX_CHARS = 2000

const FIELDS = new Set(['AXTextField', 'AXTextArea', 'AXComboBox', 'AXSearchField'])
const TOGGLES = new Set(['AXCheckBox', 'AXRadioButton', 'AXSwitch', 'AXToggle'])
const MENUS = new Set(['AXPopUpButton', 'AXMenuButton'])

// Icon fonts put private-use characters in labels.
const flat = (s: string): string => s.replace(/[\s\p{Co}]+/gu, ' ').trim()
const cut = (s: string, max: number): string => (s.length > max ? s.slice(0, max - 1) + '…' : s)
const isOn = (el: UIElement): boolean => el.selected || /^(1|true|on)$/i.test(el.value ?? '')

export function label(el: UIElement, max = MAX_LABEL): string {
  const r = el.role ?? ''
  const name = cut(flat(el.name ?? ''), max)
  // Constants such as AXDescendingSortDirection are not meant for reading.
  const value = el.value && !/^AX[A-Z]/.test(el.value) ? cut(flat(el.value), max) : ''
  let s = name
  if (FIELDS.has(r)) {
    // An unnamed field reports its kind, "search text field", as its name.
    const named = !/^(search )?text (field|area|entry area)$/.test(name)
    s = `field ${named ? name : cut(flat(el.placeholder ?? ''), max)}${value ? ` = ${value}` : ''}`
  } else if (TOGGLES.has(r)) s = `[${isOn(el) ? 'x' : ' '}] ${name}`
  else if (r === 'AXHeading') s = `# ${name}`
  else if (MENUS.has(r)) s = `${name} ▾${value ? ` ${value}` : ''}`
  else if (value) s = `${name} = ${value}`
  if (el.selected && !TOGGLES.has(r)) s += ' (selected)'
  if (el.focused && FIELDS.has(r)) s += ' (focused)'
  if (el.disabled) s += ' (disabled)'
  return s
}

export function headerOf(snap: UISnapshot): string {
  const app = snap.frontmostApp
  const window = flat(snap.window ?? '').split(` - ${app}`)[0]
  let url = (snap.url ?? '').replace(/^https?:\/\/(www\.)?/, '')
  if (url.length > 90) url = url.replace(/\?.*$/, '?…')
  return [app, window && cut(window, MAX_LABEL), cut(url, 120)].filter(Boolean).join(' | ')
}

/** Rank of plain text, which has no id of its own. */
export const PROSE = 3

export interface Line {
  text: string
  /** Lower is more useful; what a tight budget keeps first. */
  rank: number
  els: UIElement[]
}

const MARKER = /^(\d+\.|[•·–-])$/
// Wrapped lines of one paragraph touch; table rows don't, and a list item
// starts with its marker. Out of view there is only the order to go by.
const continues = (prev: UIElement, el: UIElement): boolean => {
  if (sameRow(prev, el)) return true
  if (!prev.web || MARKER.test(el.name ?? '')) return false
  if (prev.off || el.off) return true
  return el.cy - el.h / 2 - (prev.cy + prev.h / 2) < Math.min(prev.h, el.h) * 0.4
}

// Prose arrives as one element per font run and link ("the", "free", ","),
// so neighbours on a row are joined into one line without ids. A link inside
// prose stays clickable by its words.
export function toLines(items: Item[], max = MAX_LABEL): Line[] {
  const lines: Line[] = []
  let run: UIElement[] = []
  const flush = (): void => {
    if (!run.length) return
    const text = flat(run.map((e) => e.name ?? e.value ?? '').join(' ')).replace(
      / ([,.;:)])/g,
      '$1'
    )
    lines.push({ text, rank: PROSE, els: run })
    run = []
  }
  items.forEach(({ id, el }, i) => {
    const prev = run.at(-1)
    const next = items[i + 1]?.el
    const inline = (other?: UIElement): boolean =>
      !!other && other.role === 'AXStaticText' && sameRow(el, other)
    if (el.role === 'AXHeading') {
      flush()
      lines.push({ text: label(el, max), rank: 1, els: [el] })
    } else if (
      isText(el) ||
      (el.web &&
        el.role === 'AXLink' &&
        ((prev && (el.off || sameRow(prev, el))) || inline(prev) || inline(next)))
    ) {
      const length = run.reduce((n, e) => n + (e.name?.length ?? 0), 0)
      if (prev && (!continues(prev, el) || (length > MAX_RUN && !sameRow(prev, el)))) flush()
      run.push(el)
    } else {
      flush()
      const rank = el.focused || FIELDS.has(el.role ?? '') ? 0 : el.role === 'AXLink' ? 4 : 2
      lines.push({ text: `${id ? `${id} ` : ''}${label(el, max)}`, rank, els: [el] })
    }
  })
  flush()
  return lines
}

// Fills the budget with the most useful kinds first, printed in screen order.
export function fit(all: Line[], budget = MAX_CHARS): string[] {
  // Whoever asks for everything wants to read it.
  const max = budget > MAX_CHARS ? budget : MAX_TEXT
  const lines = all.map((l) => ({ ...l, text: cut(l.text, max) }))
  const keep = new Set<Line>()
  let used = 0
  for (const line of [...lines].sort((a, b) => a.rank - b.rank)) {
    if (used + line.text.length > budget) continue
    used += line.text.length + 1
    keep.add(line)
  }
  const out = lines.filter((l) => keep.has(l)).map((l) => l.text)
  if (keep.size < lines.length)
    out.push(`(${lines.length - keep.size} more: look for a word, or *)`)
  return out
}

export function outline(snap: UISnapshot, items: Item[], budget?: number): string {
  const shown = items.filter(({ el }) => !isChrome(el, snap))
  return [headerOf(snap), ...fit(toLines(shown), budget)].join('\n')
}
