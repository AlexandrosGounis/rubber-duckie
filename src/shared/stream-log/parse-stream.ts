import { describeTool } from './tool-describe'

// Parses the NDJSON that `claude -p --output-format stream-json --verbose`
// writes: `system/init` (session, model), `assistant` (text/tool_use blocks),
// `result` (final text + metrics), plus noise (rate_limit_event, stderr).
// Forgiving: non-JSON lines and truncated tail lines (from tail reads) are
// skipped, never thrown on.

export interface StreamMeta {
  sessionId: string | null
  model: string | null
  costUsd: number | null
  durationMs: number | null
  numTurns: number | null
  isError: boolean
  /** Total tool_use blocks seen across all assistant turns. */
  toolUses: number
}

export interface ParsedStreamLog extends StreamMeta {
  /** True once the terminal `result` event has been seen. */
  finished: boolean
  /** The final assistant text (clean markdown) — present once finished. */
  finalText: string | null
  /**
   * Assistant prose interleaved with one-line tool-activity markers. Grows as
   * the run proceeds, so it doubles as the live "watch it work" view.
   */
  transcript: string
  /** Per-tool counts, e.g. { Bash: 4, Edit: 3 }. */
  toolBreakdown: Record<string, number>
}

export function parseStreamLog(content: string): ParsedStreamLog {
  const out: ParsedStreamLog = {
    sessionId: null,
    model: null,
    costUsd: null,
    durationMs: null,
    numTurns: null,
    isError: false,
    toolUses: 0,
    finished: false,
    finalText: null,
    transcript: '',
    toolBreakdown: {}
  }

  const transcriptParts: string[] = []

  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line[0] !== '{') continue
    let e: Record<string, unknown>
    try {
      e = JSON.parse(line)
    } catch {
      continue // stderr noise or a truncated tail line
    }

    const type = e.type as string | undefined

    if (type === 'system' && e.subtype === 'init') {
      out.sessionId = (e.session_id as string) ?? out.sessionId
      out.model = (e.model as string) ?? out.model
      continue
    }

    if (type === 'assistant') {
      const msg = e.message as { content?: unknown[] } | undefined
      const blocks = Array.isArray(msg?.content) ? msg!.content : []
      for (const b of blocks as Array<Record<string, unknown>>) {
        if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
          transcriptParts.push(b.text.trim())
        } else if (b.type === 'tool_use') {
          const name = String(b.name ?? 'tool')
          out.toolUses += 1
          out.toolBreakdown[name] = (out.toolBreakdown[name] ?? 0) + 1
          transcriptParts.push(describeTool(name, (b.input as Record<string, unknown>) ?? {}))
        }
      }
      continue
    }

    if (type === 'result') {
      out.finished = true
      if (typeof e.result === 'string') out.finalText = e.result
      if (typeof e.num_turns === 'number') out.numTurns = e.num_turns
      if (typeof e.total_cost_usd === 'number') out.costUsd = e.total_cost_usd
      if (typeof e.duration_ms === 'number') out.durationMs = e.duration_ms
      if (typeof e.session_id === 'string') out.sessionId = e.session_id
      out.isError = e.is_error === true || e.subtype === 'error'
      continue
    }
  }

  out.transcript = transcriptParts.join('\n\n')
  return out
}

/** Just the metadata, for the scheduler to stamp onto an execution log. */
export function extractStreamMeta(content: string): StreamMeta {
  const p = parseStreamLog(content)
  return {
    sessionId: p.sessionId,
    model: p.model,
    costUsd: p.costUsd,
    durationMs: p.durationMs,
    numTurns: p.numTurns,
    isError: p.isError,
    toolUses: p.toolUses
  }
}
