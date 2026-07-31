import type { ComputerAction } from '../../shared/computer'
import { MAX_BATCH, SETTLE_MS } from './constants'
import { num } from './util'

export interface RawReply {
  thought?: unknown
  confidence?: unknown
  action?: unknown
  actions?: unknown
}

export function extractJson(text: string): RawReply | null {
  let t = text.trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) t = fence[1].trim()
  // Balanced-brace scan that honors string escapes, so braces inside JSON
  // string values can't derail it.
  const start = t.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < t.length; i++) {
    const ch = t[i]
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
    } else if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(t.slice(start, i + 1))
        } catch {
          return null
        }
      }
    }
  }
  return null
}

// Accepts both the batched shape {"thought","actions":[...]} and the legacy
// single-action shape; the top-level thought rides on the first action.
export function normalizeActions(raw: RawReply | null): ComputerAction[] | null {
  if (!raw) return null
  if (Array.isArray(raw.actions)) {
    const list = raw.actions
      .filter((o): o is ComputerAction => !!o && typeof (o as ComputerAction).action === 'string')
      .slice(0, MAX_BATCH)
    if (!list.length) return null
    if (typeof raw.thought === 'string' && raw.thought && !list[0].thought) {
      list[0].thought = raw.thought
    }
    return list
  }
  if (typeof raw.action === 'string') return [raw as ComputerAction]
  return null
}

export function describe(a: ComputerAction): string {
  switch (a.action) {
    case 'move_mouse':
      return `move to (${num(a.x, a.cx)}, ${num(a.y, a.cy)})`
    case 'click':
    case 'right_click':
    case 'double_click': {
      const xy = num(a.x, a.cx) != null ? ` at (${num(a.x, a.cx)}, ${num(a.y, a.cy)})` : ''
      return `${a.action.replace('_', ' ')}${xy}`
    }
    case 'type_text':
      return `type "${(a.text ?? '').slice(0, 60)}"`
    case 'press_key':
      return `press ${(a.modifiers ?? []).join('+')}${a.modifiers?.length ? '+' : ''}${a.key}`
    case 'scroll':
      return `scroll (${a.dx ?? 0}, ${a.dy ?? 0})`
    case 'activate_app':
      return `activate ${a.name}`
    case 'wait':
      return `wait ${a.ms ?? SETTLE_MS}ms`
    case 'ask_user':
      return a.question ?? 'asks you a question'
    case 'done':
      return a.summary ?? 'done'
    case 'fail':
      return a.reason ?? 'failed'
    default:
      return a.action
  }
}
