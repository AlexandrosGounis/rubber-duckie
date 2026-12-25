// Decides what in an AX snapshot is worth a token.
import type { UIElement, UISnapshot } from './native'
import { isBrowser } from './settle'

const TITLE_BUTTONS = /^(close|zoom|minimi[sz]e|full ?screen) button$/i
const SCROLL_PARTS = /page button$|arrow button$/
const INERT = new Set([
  'AXScrollBar',
  'AXValueIndicator',
  'AXTabGroup',
  'AXToolbar',
  'AXWebArea',
  'AXRuler',
  'AXRulerMarker'
])
// Containers and pictures only repeat what their children or caption say.
const WRAPPERS = new Set([
  'AXGroup',
  'AXWindow',
  'AXSheet',
  'AXTable',
  'AXOutline',
  'AXList',
  'AXImage'
])
// What the native walk falls back to when a control has no name of its own.
const UNNAMED = /^(button|link|image|text|group|checkbox|pop ?up button|menu button|menu item)$/
const NO_ALT = /^To get missing image descriptions/
const TEXTUAL = new Set(['AXStaticText', 'AXListMarker', 'AXHeading'])

const within = (el: UIElement, box: UIElement): boolean =>
  Math.abs(el.cx - box.cx) <= box.w / 2 + 4 && Math.abs(el.cy - box.cy) <= box.h / 2 + 4
const top = (e: UIElement): number => e.cy - e.h / 2
/** Overlap, not equal centers: a link sits on the last line of a wrapped text. */
export const sameRow = (a: UIElement, b: UIElement): boolean =>
  !a.off &&
  !b.off &&
  Math.min(top(a) + a.h, top(b) + b.h) - Math.max(top(a), top(b)) >= Math.min(a.h, b.h) / 2
// Labels are cut at different lengths depending on the attribute they are from.
const repeats = (label = '', words = ''): boolean =>
  !!words && (label.includes(words) || (label.length > 60 && words.startsWith(label)))

export const isText = (el: UIElement): boolean => TEXTUAL.has(el.role ?? '')
/** The menu bar, and in a browser its toolbar and tabs: clickable, not listed. */
export const isChrome = (el: UIElement, snap: UISnapshot): boolean =>
  el.role === 'AXMenuBarItem' || (!el.web && (!!snap.webEls || isBrowser(snap)))

// A named group with nothing readable inside is a target in its own right: a
// drop zone, a chart, a canvas.
const isLeaf = (el: UIElement, next?: UIElement): boolean =>
  el.role === 'AXGroup' &&
  !!el.name &&
  !el.off &&
  Math.min(el.w, el.h) >= 40 &&
  !(next && within(next, el))

// Drops inert elements, duplicates from nested AX trees, and any text inside
// or beside a control that already carries the same words.
export function slim(snap: UISnapshot): UIElement[] {
  const seen = new Set<string>()
  const out: UIElement[] = []
  let owner: UIElement | undefined
  for (const [i, el] of snap.elements.entries()) {
    if (!el.name && !el.value && !el.placeholder && !el.focused) continue
    if (INERT.has(el.role ?? '')) continue
    const name = el.name?.replace(/…$/, '').trim() ?? ''
    if (TITLE_BUTTONS.test(name) || SCROLL_PARTS.test(name)) continue
    if (NO_ALT.test(name)) continue
    if (UNNAMED.test(name) && !el.value && !el.placeholder && !el.focused) continue
    if (
      WRAPPERS.has(el.role ?? '') &&
      !el.value &&
      !el.placeholder &&
      !isLeaf(el, snap.elements[i + 1])
    )
      continue
    if (el.role === 'AXDisclosureTriangle' && /^\d$/.test(name)) continue
    const key = `${el.role}|${name}|${el.value ?? ''}|${el.cx}|${el.cy}`
    if (seen.has(key)) continue
    seen.add(key)
    if (isText(el) && el.role !== 'AXHeading') {
      if (name && name === owner?.name && out.at(-1) === owner) continue
      const near = owner && (el.off || within(el, owner) || sameRow(el, owner))
      if (near && repeats(owner?.name?.replace(/…$/, ''), name)) continue
      if (!/[\p{L}\p{N}]/u.test(name) && !el.value && out.at(-1)?.role !== 'AXStaticText') continue
    } else {
      // A title that is also a link: the link says it and can be clicked.
      const above = out.at(-1)
      if (
        above?.role === 'AXHeading' &&
        !isText(el) &&
        repeats(name, above.name?.replace(/…$/, ''))
      )
        out.pop()
      owner = el
    }
    out.push(el)
  }
  return out
}
