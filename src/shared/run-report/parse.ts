import type { Confidence, ParsedReport, Verdict } from './report'

// Parses the trailing `nous-report` fenced block each run is nudged to emit
// (contract: `nudgePrompt` in src/shared/schedule.ts). Forgiving by design:
// malformed blocks return null and the renderer falls back to the raw
// transcript — the contract is a soft steer, not a hard requirement.

const FENCE_RE = /```nous-report\s*\n([\s\S]*?)\n?```/g

/**
 * Remove nous-report fenced blocks for display (the chat view hides the
 * machine-facing report; the log data keeps it). Also drops an unterminated
 * trailing block so a half-streamed fence never renders as a code block.
 */
export function stripReportBlocks(content: string): string {
  return content.replace(/```nous-report\s*\n[\s\S]*?(?:\n?```|$)/g, '').trim()
}

// Multiple blocks can appear if Claude retried mid-run; the LAST one is the
// authoritative answer.
function findReportBlock(content: string): string | null {
  let match: RegExpExecArray | null
  let last: string | null = null
  while ((match = FENCE_RE.exec(content)) !== null) {
    last = match[1]
  }
  return last
}

function normalizeVerdict(raw: string): Verdict | null {
  const v = raw.trim().toUpperCase()
  if (v === 'DONE' || v === 'PARTIAL' || v === 'BLOCKED') return v
  return null
}

function normalizeConfidence(raw: string): Confidence | null {
  const c = raw.trim().toLowerCase()
  if (c === 'high' || c === 'medium' || c === 'low') return c
  return null
}

function normalizeScore(raw: string): number | null {
  // Accept "7", "7/10", "7.5", " 8 / 10 ".
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)\s*(?:\/\s*10)?$/)
  if (!m) return null
  const n = Math.round(parseFloat(m[1]))
  if (Number.isNaN(n)) return null
  return Math.max(0, Math.min(10, n))
}

type ListKey = 'changed' | 'followups'

/**
 * Tiny YAML-subset parser: top-level `key: value` lines and lists under
 * `changed:` / `followups:` with `- item` entries. Anything else is ignored.
 */
function parseBlock(block: string): ParsedReport {
  const result: ParsedReport = {
    verdict: null,
    confidence: null,
    score: null,
    summary: null,
    changed: [],
    followups: [],
    next: null
  }

  const lines = block.split(/\r?\n/)
  let listKey: ListKey | null = null

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    if (line.trim() === '') {
      listKey = null
      continue
    }

    // List items belong to whichever key was last opened.
    const listMatch = line.match(/^\s*-\s+(.+)$/)
    if (listMatch && listKey) {
      const item = stripQuotes(listMatch[1].trim())
      if (item) result[listKey].push(item)
      continue
    }

    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
    if (!kv) {
      listKey = null
      continue
    }
    const key = kv[1].toLowerCase()
    const value = kv[2].trim()
    listKey = null

    if (key === 'verdict') {
      result.verdict = normalizeVerdict(value)
    } else if (key === 'confidence') {
      result.confidence = normalizeConfidence(value)
    } else if (key === 'score') {
      result.score = normalizeScore(value)
    } else if (key === 'summary') {
      result.summary = stripQuotes(value) || null
    } else if (key === 'next') {
      result.next = stripQuotes(value) || null
    } else if (key === 'changed' || key === 'followups') {
      // Support inline form `changed: []` or `changed: [a, b]`.
      if (value === '' || value === '[]') {
        listKey = key // further `- item` lines may follow
      } else if (value.startsWith('[') && value.endsWith(']')) {
        const inner = value.slice(1, -1).trim()
        if (inner) {
          for (const item of inner.split(',')) {
            const s = stripQuotes(item.trim())
            if (s) result[key].push(s)
          }
        }
      } else {
        // Single value on the same line.
        const s = stripQuotes(value)
        if (s) result[key].push(s)
      }
    }
  }

  return result
}

function stripQuotes(s: string): string {
  const t = s.trim()
  if (t.length >= 2) {
    const first = t[0]
    const last = t[t.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return t.slice(1, -1)
    }
  }
  return t
}

export function parseRunReport(content: string): ParsedReport | null {
  const block = findReportBlock(content)
  if (block === null) return null
  const parsed = parseBlock(block)
  // Require at least a verdict to consider the block valid; everything
  // else is best-effort.
  if (parsed.verdict === null) return null
  return parsed
}
