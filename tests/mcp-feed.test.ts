import { describe, expect, it } from 'vitest'
import { fit, headerOf, label, toLines } from '../mcp/format'
import { search } from '../mcp/look'
import { slim } from '../mcp/slim'
import { buildState, renderFeed } from '../mcp/state'
import { matchText } from '../mcp/targets'
import type { UIElement, UISnapshot } from '../mcp/native'

const el = (role: string, name: string, cx: number, cy: number, extra = {}): UIElement => ({
  role: `AX${role}`,
  name,
  cx,
  cy,
  w: 10,
  h: 10,
  ...extra
})

const snap = (elements: UIElement[], app = 'Notes', url?: string): UISnapshot => ({
  screen: { width: 1000, height: 800 },
  mouse: { x: 0, y: 0 },
  frontmostApp: app,
  url,
  elements
})

const many = (n: number): UIElement[] =>
  Array.from({ length: n }, (_, i) => el('Button', `item ${i}`, 10, 20 * i))
const idOf = (s: ReturnType<typeof buildState>, name: string): number | undefined =>
  [...s.items].find(([, e]) => e.name === name)?.[0]

describe('labels', () => {
  it('says only what the model needs to act', () => {
    expect(label(el('Link', 'Help', 1, 2))).toBe('Help')
    expect(label(el('CheckBox', 'Wi-Fi', 1, 2, { value: '1' }))).toBe('[x] Wi-Fi')
    expect(label(el('RadioButton', 'Dark', 1, 2, { value: '0' }))).toBe('[ ] Dark')
    const field = { value: 'Venice', focused: true, placeholder: 'City' }
    expect(label(el('TextField', 'From', 1, 2, field))).toBe('field From = Venice (focused)')
    const search = { placeholder: 'Search' }
    expect(label(el('TextField', 'search text field', 1, 2, search))).toBe('field Search')
    expect(label(el('Button', 'Go', 1, 2, { disabled: true }))).toBe('Go (disabled)')
  })

  it('keeps the header to app, title and a short url', () => {
    const s = snap([], 'Safari', `https://www.a.test/x?token=${'x'.repeat(400)}`)
    s.window = 'Inbox - Safari - Profile'
    expect(headerOf(s)).toBe('Safari | Inbox | a.test/x?…')
  })
})

describe('slimming', () => {
  it('drops unnamed, duplicate and inert elements', () => {
    const a = el('Button', 'OK', 1, 2)
    const junk = [
      { role: 'AXGroup', cx: 5, cy: 5, w: 1, h: 1 },
      el('ScrollBar', '0', 9, 9),
      el('Button', 'zoom button', 9, 9),
      el('Group', 'Site', 9, 9)
    ]
    expect(slim(snap([a, { ...a }, ...junk]))).toHaveLength(1)
  })

  it('keeps a named group only when nothing inside it can be read', () => {
    const big = { w: 200, h: 200 }
    const page = snap([
      { ...el('Group', 'Toolbar', 100, 100), ...big },
      el('Button', 'Bold', 100, 100),
      { ...el('Group', 'drop zone', 600, 600), ...big }
    ])
    expect(slim(page).map((e) => e.name)).toEqual(['Bold', 'drop zone'])
  })

  it('drops text that repeats its control, not the same word elsewhere', () => {
    const page = snap([
      { ...el('Link', 'Help centre', 100, 50), w: 80, h: 20 },
      el('StaticText', 'Help', 90, 51),
      el('StaticText', 'Help', 600, 600)
    ])
    expect(slim(page).map((e) => `${e.role} ${e.cx}`)).toEqual(['AXLink 100', 'AXStaticText 600'])
  })

  it('joins a sentence split by links and fonts into one line', () => {
    const web = { web: true }
    const items = [
      el('StaticText', 'the', 10, 50, web),
      el('Link', 'free', 30, 50, web),
      el('StaticText', 'encyclopedia', 60, 50, web),
      el('StaticText', '.', 80, 50, web),
      el('Link', 'Log in', 10, 200, web)
    ].map((e, i) => ({ id: i + 1, el: e }))
    expect(toLines(items).map((l) => l.text)).toEqual(['the free encyclopedia.', '5 Log in'])
  })

  it('shows a linked title once, as the link', () => {
    const page = snap([
      el('Heading', 'Big news', 100, 50),
      { ...el('Link', 'Big news', 100, 50), w: 80, h: 20 },
      el('StaticText', 'Big news', 100, 50)
    ])
    expect(slim(page).map((e) => e.role)).toEqual(['AXLink'])
  })

  it('keeps table rows apart', () => {
    const items = [
      el('StaticText', 'Chip', 10, 50),
      el('StaticText', 'Apple M1', 90, 50),
      el('StaticText', 'Memory', 10, 87),
      el('StaticText', '8 GB', 90, 87)
    ].map((e, i) => ({ id: i + 1, el: e }))
    expect(toLines(items).map((l) => l.text)).toEqual(['Chip Apple M1', 'Memory 8 GB'])
  })

  it('spends a tight budget on fields and headings before links', () => {
    const items = [
      ...Array.from({ length: 50 }, (_, i) => el('Link', `link number ${i}`, 10, 20 * i)),
      el('TextField', 'Search', 500, 5)
    ].map((e, i) => ({ id: i + 1, el: e }))
    const out = fit(toLines(items), 200)
    expect(out).toContain('51 field Search')
    expect(out.at(-1)).toMatch(/^\(\d+ more: look for a word, or \*\)$/)
  })
})

describe('updates', () => {
  it('sends a full state first, then only what changed', () => {
    const first = buildState(snap([...many(20), el('Button', 'Go', 500, 500)]))
    expect(renderFeed(first).kind).toBe('full')
    const go = el('Button', 'Go', 500, 500, { disabled: true })
    const out = renderFeed(
      buildState(snap([...many(20), go, el('Link', 'Hi', 9, 9)]), first),
      first
    )
    expect(out).toEqual({ kind: 'diff', text: '21 Go (disabled)\n22 Hi' })
  })

  it('lists removed ids as ranges and reports an unchanged screen', () => {
    const first = buildState(snap(many(20)))
    expect(renderFeed(buildState(snap(many(17)), first), first).text).toBe('gone: 18-20')
    expect(renderFeed(buildState(snap(many(20)), first), first).kind).toBe('same')
  })

  it('does not report scrolling, but knows the new positions', () => {
    const first = buildState(snap(many(20)))
    const next = buildState(snap(many(20).map((e) => ({ ...e, cy: e.cy + 300 }))), first)
    expect(renderFeed(next, first).kind).toBe('same')
    expect(next.items.get(1)?.cy).toBe(300)
  })

  it('keeps a text field id while its content changes', () => {
    const field = (v: string): UIElement => el('TextField', v, 5, 5, { focused: true })
    const first = buildState(snap([...many(20), field('a')]))
    const next = buildState(snap([...many(20), field('ab')]), first)
    expect(renderFeed(next, first).text).toBe('21 field ab (focused)')
  })

  it('falls back to a full state on an app switch, a new page or a new screen', () => {
    const first = buildState(snap(many(20), 'Slack', 'https://a.test/'))
    const kind = (s: UISnapshot): string => renderFeed(buildState(s, first), first).kind
    expect(kind(snap(many(20), 'Finder'))).toBe('full')
    expect(kind(snap(many(20), 'Slack', 'https://b.test/'))).toBe('full')
    const other = many(20).map((e) => ({ ...e, name: `new ${e.name}` }))
    expect(kind(snap(other, 'Slack', 'https://a.test/'))).toBe('full')
  })

  it('keeps ids of same-named elements when another one appears before them', () => {
    const tabs = [el('Button', 'Close', 300, 50), el('Button', 'Close', 600, 50)]
    const first = buildState(snap([...many(20), ...tabs]))
    const next = buildState(snap([el('Button', 'Close', 900, 150), ...many(20), ...tabs]), first)
    expect(renderFeed(next, first).text).toBe('23 Close')
    expect(next.items.get(21)?.cx).toBe(300)
  })

  it('never gives one id to two elements across unreported states', () => {
    const first = buildState(snap(many(3)))
    const middle = buildState(snap([...many(3), el('Button', 'A', 5, 5)]), first)
    const last = buildState(snap([...many(3), el('Button', 'B', 6, 6)]), middle)
    expect(idOf(last, 'B')).not.toBe(idOf(middle, 'A'))
  })

  it('hides the browser toolbar but reports a prompt that appears in it', () => {
    const page = many(20).map((e) => ({ ...e, web: true }))
    const s = (extra: UIElement[]): UISnapshot => ({
      ...snap([...extra, ...page], 'Safari'),
      webEls: 20
    })
    const bar = el('Button', 'Reload', 5, 5)
    const first = buildState(s([bar]))
    expect(renderFeed(first).text).not.toContain('Reload')
    const next = buildState(s([bar, el('Button', 'Allow camera', 50, 50)]), first)
    expect(renderFeed(next, first).text).toContain('Allow camera')
  })
})

describe('finding by text', () => {
  const page = [
    el('StaticText', 'Name', 10, 10),
    el('TextField', 'Name', 90, 10),
    el('Button', 'Search', 10, 50),
    el('Button', 'Search tabs', 10, 90)
  ]

  it('prefers controls and whole labels', () => {
    const hit = (t: string): (string | undefined)[] =>
      matchText(page, t, snap(page)).map((e) => `${e.role} ${e.name}`)
    expect(hit('name')).toEqual(['AXTextField Name'])
    expect(hit('Search')).toEqual(['AXButton Search'])
    expect(hit('nothing')).toEqual([])
  })

  it('lets exact capitalisation decide between twins', () => {
    const twins = [el('Link', 'Privacy Policy', 1, 1), el('Link', 'Privacy policy', 2, 2)]
    expect(matchText(twins, 'Privacy policy', snap(twins)).map((e) => e.cx)).toEqual([2])
    expect(matchText(twins, 'privacy policy', snap(twins))).toHaveLength(2)
  })

  it('returns every equally good match, so the caller can refuse to guess', () => {
    const twins = [el('Button', 'Close', 1, 1), el('Button', 'Close', 2, 2)]
    expect(matchText(twins, 'Close', snap(twins))).toHaveLength(2)
  })

  it('says which item a short match belongs to', () => {
    const w = { web: true }
    const shop = snap([
      el('Link', 'A Year in Provence', 10, 50, w),
      el('StaticText', '£56.88', 10, 90, w),
      el('Link', 'Full Moon over Noah', 10, 150, w),
      el('StaticText', '£49.43', 10, 190, w)
    ])
    expect(search(shop, '£56')).toEqual(['A Year in Provence: £56.88'])
  })

  it('keeps list items whole when they are scrolled out of view', () => {
    const off = { web: true, off: true, w: 0, h: 0 }
    const list = snap([
      el('StaticText', '1.', 5, 999, off),
      el('Link', 'First story', 5, 999, off),
      el('Link', '7 comments', 5, 999, off),
      el('StaticText', '2.', 5, 999, off),
      el('Link', 'Second story', 5, 999, off),
      el('Link', '9 comments', 5, 999, off)
    ])
    expect(search(list, 'comments')).toEqual([
      '1. First story 7 comments',
      '2. Second story 9 comments'
    ])
  })

  it('leaves the address bar out unless nothing on the page matches', () => {
    const page = { ...snap([el('TextField', 'Address', 5, 5, { value: 'a.test/duck' })], 'Safari') }
    const body = el('StaticText', 'A duck in the text of the page', 5, 90, { web: true })
    expect(search({ ...page, elements: [...page.elements, body] }, 'duck')).toEqual([body.name])
    expect(search(page, 'duck')).toEqual(['field Address = a.test/duck'])
  })

  it('answers with the matching rows only, value included', () => {
    const rows = snap([
      el('StaticText', 'Chip', 10, 50),
      el('StaticText', 'Apple M1', 90, 50),
      el('StaticText', 'Serial number', 10, 87),
      el('StaticText', 'XYZ', 90, 87)
    ])
    expect(search(rows, 'chip | memory')).toEqual(['Chip Apple M1'])
  })
})
