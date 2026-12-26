// The step language: one short line per step instead of a JSON object each,
// because the model pays most for the tokens it writes.
import type { Action } from './actions'

/** Shown to the person at the screen; touches nothing. */
export type Message = 'point' | 'circle' | 'say'

export type Step = Omit<Action, 'action'> & {
  action: Action['action'] | Message
  /** Element id, visible text, or "x,y". */
  at?: string
  to?: string
  /** Pressed right after the previous key, as in "key down down return". */
  chained?: boolean
}

/** What a model is told about the language. */
export const STEP_HELP = `open Safari (or a url, in a new tab)
click Sign in (also rclick, dclick, hover)
type hello
key cmd+l
scroll down 600
drag 12 > 15
say Comparing dates (caption for the user)
circle 12 Cheapest: €51 (red ring and label on an id or "quoted text", to show an answer; or: point 12 Type your password)
A target is an id, visible text, or x,y. Apps, pages and targets are waited for and scrolled to, so never add waits; chain the whole task without looking first and prefer shortcuts.`

const CLICKS: Record<string, Partial<Step>> = {
  click: { action: 'click' },
  rclick: { action: 'click', button: 'right' },
  dclick: { action: 'click', count: 2 },
  hover: { action: 'move_mouse' }
}
const DIRECTIONS = ['up', 'down', 'left', 'right']

const unquote = (s: string): string => s.trim().replace(/^(["'])(.*)\1$/, '$2')

function keyStep(combo: string): Step {
  const parts = combo.endsWith('+') ? [...combo.slice(0, -1).split('+'), '+'] : combo.split('+')
  const [key, ...mods] = parts.filter(Boolean).reverse()
  const names: Record<string, string> = {
    command: 'cmd',
    option: 'alt',
    opt: 'alt',
    control: 'ctrl'
  }
  return {
    action: 'press_key',
    key:
      key.length === 1 || /^enter$/i.test(key) ? key.toLowerCase().replace('enter', 'return') : key,
    modifiers: mods.reverse().map((m) => names[m.toLowerCase()] ?? m.toLowerCase())
  }
}

function parseLine(line: string): Step[] | null {
  const verb = /^\S+/.exec(line)![0].toLowerCase()
  // Typed text keeps its own leading and trailing spaces.
  const raw = line.slice(verb.length + 1)
  const rest = raw.trim()
  if (verb === 'type') return raw ? [{ action: 'type_text', text: raw }] : null
  if (verb === 'wait')
    return /^\d*(ms)?$/.test(rest) ? [{ action: 'wait', ms: parseInt(rest) || 1000 }] : null
  if (verb === 'say') return [{ action: 'say', text: rest }]
  if (!rest) return null
  if (CLICKS[verb]) return [{ ...(CLICKS[verb] as Step), at: unquote(rest) }]
  if (verb === 'open') return [{ action: 'activate_app', name: unquote(rest) }]
  if (verb === 'key')
    return rest.split(/\s+/).map((k, i) => ({ ...keyStep(k), ...(i && { chained: true }) }))
  if (verb === 'hold') {
    const m = /^(.*?)(?:\s+(\d+)ms)?$/.exec(rest)!
    return [{ action: 'drag', at: unquote(m[1]), hold_ms: m[2] ? Number(m[2]) : undefined }]
  }
  if (verb === 'drag') {
    const [from, to, extra] = rest.split(/\s+->?\s+|\s+>\s+/)
    return to && !extra ? [{ action: 'drag', at: unquote(from), to: unquote(to) }] : null
  }
  if (verb === 'scroll') {
    const m = /^(\w+)(?:\s+(\d+)(?:px)?)?(?:\s+at\s+(.+))?$/.exec(rest)
    if (!m || !DIRECTIONS.includes(m[1])) return null
    const direction = m[1] as Step['direction']
    const amount = m[2] ? Number(m[2]) : undefined
    return [{ action: 'scroll', direction, amount, at: m[3] && unquote(m[3]) }]
  }
  if (verb === 'point' || verb === 'circle') {
    const m = /^("[^"]+"|\S+)\s*(.*)$/.exec(rest)!
    return [{ action: verb, at: unquote(m[1]), text: m[2] }]
  }
  return null
}

export const isMessage = (s: Step): boolean => ['say', 'point', 'circle'].includes(s.action)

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
