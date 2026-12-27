// The step language: one short line per step instead of a JSON object each,
// because the model pays most for the tokens it writes.
import type { Button, Direction } from './actions'

export type MessageStep =
  | { action: 'say'; text: string }
  | { action: 'point' | 'circle'; at: string; text: string }

export type InputStep =
  | { action: 'click'; at: string; button?: Button; count?: number }
  | { action: 'move_mouse'; at: string }
  | { action: 'drag'; at: string; to?: string; hold_ms?: number }
  | { action: 'scroll'; direction: Direction; amount?: number; at?: string }
  | { action: 'type_text'; text: string }
  | { action: 'press_key'; key: string; modifiers: string[]; chained?: boolean }
  | { action: 'activate_app'; name: string }
  | { action: 'wait'; ms: number }

export type Step = InputStep | MessageStep
type StepOf<A extends Step['action']> = Extract<Step, { action: A }>

export const STEP_HELP = `open Safari (or a url, in a new tab)
click Sign in (also rclick, dclick, hover)
type hello
key cmd+l
scroll down 600
drag 12 > 15
say Comparing dates (caption for the user)
circle 12 Cheapest: €51 (red ring and label on an id or "quoted text", to show an answer; or: point 12 Type your password)
A target is an id, visible text, or x,y. Apps, pages and targets are waited for and scrolled to, so never add waits; chain the whole task without looking first and prefer shortcuts.`

type Pointing = StepOf<'click' | 'move_mouse'>
const CLICKS = new Map<string, (at: string) => Pointing>([
  ['click', (at) => ({ action: 'click', at })],
  ['rclick', (at) => ({ action: 'click', button: 'right', at })],
  ['dclick', (at) => ({ action: 'click', count: 2, at })],
  ['hover', (at) => ({ action: 'move_mouse', at })]
])
const DIRECTIONS: Direction[] = ['up', 'down', 'left', 'right']
const MODIFIERS = new Map([
  ['command', 'cmd'],
  ['option', 'alt'],
  ['opt', 'alt'],
  ['control', 'ctrl']
])

const unquote = (s: string): string => s.trim().replace(/^(["'])(.*)\1$/, '$2')

function keyStep(combo: string): StepOf<'press_key'> {
  const parts = combo.endsWith('+') ? [...combo.slice(0, -1).split('+'), '+'] : combo.split('+')
  const [key, ...mods] = parts.filter(Boolean).reverse()
  return {
    action: 'press_key',
    key:
      key.length === 1 || /^enter$/i.test(key) ? key.toLowerCase().replace('enter', 'return') : key,
    modifiers: mods.reverse().map((m) => MODIFIERS.get(m.toLowerCase()) ?? m.toLowerCase())
  }
}

function parseLine(line: string): Step[] | null {
  const verb = line.split(/\s/, 1)[0].toLowerCase()
  const raw = line.slice(verb.length + 1)
  const rest = raw.trim()
  if (verb === 'type') return raw ? [{ action: 'type_text', text: raw }] : null
  if (verb === 'wait')
    return /^\d*(ms)?$/.test(rest) ? [{ action: 'wait', ms: parseInt(rest) || 1000 }] : null
  if (verb === 'say') return [{ action: 'say', text: rest }]
  if (!rest) return null
  const click = CLICKS.get(verb)
  if (click) return [click(unquote(rest))]
  if (verb === 'open') return [{ action: 'activate_app', name: unquote(rest) }]
  if (verb === 'key')
    return rest.split(/\s+/).map((k, i) => ({ ...keyStep(k), ...(i && { chained: true }) }))
  if (verb === 'hold') {
    const m = /^(.*?)(?:\s+(\d+)ms)?$/.exec(rest)
    return m && [{ action: 'drag', at: unquote(m[1]), hold_ms: m[2] ? Number(m[2]) : undefined }]
  }
  if (verb === 'drag') {
    const [from, to, extra] = rest.split(/\s+->?\s+|\s+>\s+/)
    return to && !extra ? [{ action: 'drag', at: unquote(from), to: unquote(to) }] : null
  }
  if (verb === 'scroll') {
    const m = /^(\w+)(?:\s+(\d+)(?:px)?)?(?:\s+at\s+(.+))?$/.exec(rest)
    const direction = DIRECTIONS.find((d) => d === m?.[1])
    if (!m || !direction) return null
    const amount = m[2] ? Number(m[2]) : undefined
    return [{ action: 'scroll', direction, amount, at: m[3] && unquote(m[3]) }]
  }
  if (verb === 'point' || verb === 'circle') {
    const m = /^("[^"]+"|\S+)\s*(.*)$/.exec(rest)
    return m && [{ action: verb, at: unquote(m[1]), text: m[2] }]
  }
  return null
}

export const isMessage = (s: Step): s is MessageStep =>
  s.action === 'say' || s.action === 'point' || s.action === 'circle'

export const targetOf = (s: Step): string | undefined => ('at' in s ? s.at : undefined)

export function parseSteps(script: string): Step[] | string {
  const steps: Step[] = []
  for (const line of script.split('\n').map((l) => l.replace(/^\s+|\r$/g, ''))) {
    if (!line) continue
    const parsed = parseLine(line)
    if (!parsed) return `cannot read step "${line}", so nothing was done`
    steps.push(...parsed)
  }
  return steps.length ? steps : 'no steps given'
}
