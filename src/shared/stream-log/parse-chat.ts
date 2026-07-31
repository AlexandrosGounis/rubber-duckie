import { describeTool } from './tool-describe'

/** One question from Claude Code's AskUserQuestion tool. */
export interface ChatQuestion {
  question: string
  header?: string
  multiSelect?: boolean
  options: Array<{ label: string; description?: string }>
}

export type ChatSegment =
  | { kind: 'text'; text: string; partial?: boolean }
  | { kind: 'tool'; name: string; detail: string }
  | { kind: 'question'; questions: ChatQuestion[] }

export interface ParsedChatTurn {
  segments: ChatSegment[]
  /** True once the terminal `result` event has been seen. */
  finished: boolean
  isError: boolean
}

/** Forgiving extraction of AskUserQuestion's input — null if malformed. */
function parseQuestions(input: Record<string, unknown>): ChatQuestion[] | null {
  if (!Array.isArray(input.questions)) return null
  const parsed: ChatQuestion[] = []
  for (const q of input.questions as Array<Record<string, unknown>>) {
    if (!q || typeof q.question !== 'string' || !Array.isArray(q.options)) continue
    const options = (q.options as Array<Record<string, unknown>>)
      .filter((o) => o && typeof o.label === 'string')
      .map((o) => ({
        label: o.label as string,
        description: typeof o.description === 'string' ? o.description : undefined
      }))
    if (options.length === 0) continue
    parsed.push({
      question: q.question,
      header: typeof q.header === 'string' ? q.header : undefined,
      multiSelect: q.multiSelect === true,
      options
    })
  }
  return parsed.length > 0 ? parsed : null
}

/**
 * Parse one run's NDJSON log into the assistant's side of a chat turn. Same
 * forgiving line handling as parseStreamLog, but text and tool activity stay
 * separate (and ordered) instead of flattening into one transcript string.
 */
export function parseChatSegments(content: string): ParsedChatTurn {
  const out: ParsedChatTurn = { segments: [], finished: false, isError: false }
  let lastText: string | null = null
  // Text accumulated from stream_event token deltas since the last complete
  // assistant message. The complete message supersedes it when it lands, so
  // this only ever represents the block Claude is typing right now.
  let partial = ''

  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line[0] !== '{') continue
    let e: Record<string, unknown>
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }

    // Token-level deltas from --include-partial-messages.
    if (e.type === 'stream_event') {
      const ev = e.event as Record<string, unknown> | undefined
      if (ev?.type === 'content_block_delta') {
        const delta = ev.delta as Record<string, unknown> | undefined
        if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
          partial += delta.text
        }
      }
      continue
    }

    if (e.type === 'assistant') {
      const msg = e.message as { content?: unknown[] } | undefined
      const blocks = Array.isArray(msg?.content) ? msg!.content : []
      for (const b of blocks as Array<Record<string, unknown>>) {
        if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
          lastText = b.text.trim()
          out.segments.push({ kind: 'text', text: lastText })
        } else if (b.type === 'tool_use') {
          const name = String(b.name ?? 'tool')
          // AskUserQuestion fails in headless mode ("no user to ask"), but
          // its input carries the full structured question — surface it so
          // the user can answer from the chat and the session continues.
          const questions =
            name === 'AskUserQuestion'
              ? parseQuestions((b.input as Record<string, unknown>) ?? {})
              : null
          if (questions) {
            out.segments.push({ kind: 'question', questions })
          } else {
            out.segments.push({
              kind: 'tool',
              name,
              detail: describeTool(name, (b.input as Record<string, unknown>) ?? {})
            })
          }
        }
      }
      partial = ''
      continue
    }

    if (e.type === 'result') {
      out.finished = true
      out.isError = e.is_error === true || e.subtype === 'error'
      // The result's final text normally repeats the last assistant text
      // block; only append it when it adds something we haven't shown.
      if (typeof e.result === 'string' && e.result.trim() && e.result.trim() !== lastText) {
        out.segments.push({ kind: 'text', text: e.result.trim() })
      }
      partial = ''
    }
  }

  // Whatever Claude is mid-sentence on right now — render it live. Once the
  // run is finished there is nothing in flight, so leftovers are dropped.
  if (!out.finished && partial.trim()) {
    out.segments.push({ kind: 'text', text: partial.trim(), partial: true })
  }

  return out
}
