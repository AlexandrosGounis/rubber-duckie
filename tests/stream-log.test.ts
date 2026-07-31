import { describe, it, expect } from 'vitest'
import {
  parseStreamLog,
  extractStreamMeta,
  formatCost,
  formatDuration
} from '../src/shared/stream-log'

// A realistic stream-json log (the shape `claude -p --output-format
// stream-json --verbose` produces), plus some stderr noise.
const SAMPLE = [
  JSON.stringify({
    type: 'system',
    subtype: 'init',
    session_id: 'abc-123',
    model: 'claude-opus-4-8',
    tools: ['Bash', 'Edit']
  }),
  JSON.stringify({ type: 'rate_limit_event', session_id: 'abc-123' }),
  'some stderr line that is not json',
  JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'thinking', thinking: 'hmm' }] }
  }),
  JSON.stringify({
    type: 'assistant',
    message: {
      content: [{ type: 'tool_use', name: 'Bash', input: { command: 'yarn test' } }]
    }
  }),
  JSON.stringify({
    type: 'user',
    message: { content: [{ type: 'tool_result', is_error: false }] }
  }),
  JSON.stringify({
    type: 'assistant',
    message: {
      content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/repo/src/auth.ts' } }]
    }
  }),
  JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'text', text: 'All tests pass now.' }] }
  }),
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'Fixed the auth test.\n\n```nous-report\nverdict: DONE\n```',
    num_turns: 4,
    total_cost_usd: 0.1823,
    duration_ms: 134000,
    session_id: 'abc-123'
  })
].join('\n')

describe('parseStreamLog', () => {
  it('extracts metadata from the result event', () => {
    const p = parseStreamLog(SAMPLE)
    expect(p.finished).toBe(true)
    expect(p.sessionId).toBe('abc-123')
    expect(p.model).toBe('claude-opus-4-8')
    expect(p.numTurns).toBe(4)
    expect(p.costUsd).toBeCloseTo(0.1823)
    expect(p.durationMs).toBe(134000)
    expect(p.isError).toBe(false)
  })

  it('counts tool uses and builds a breakdown', () => {
    const p = parseStreamLog(SAMPLE)
    expect(p.toolUses).toBe(2)
    expect(p.toolBreakdown).toEqual({ Bash: 1, Edit: 1 })
  })

  it('captures the clean final text (with the report footer intact)', () => {
    const p = parseStreamLog(SAMPLE)
    expect(p.finalText).toContain('Fixed the auth test.')
    expect(p.finalText).toContain('nous-report')
  })

  it('reconstructs a readable transcript with tool markers', () => {
    const p = parseStreamLog(SAMPLE)
    expect(p.transcript).toMatch(/yarn test/)
    expect(p.transcript).toMatch(/Edit/)
    expect(p.transcript).toMatch(/All tests pass now\./)
  })

  it('skips non-json and is not finished without a result event', () => {
    const partial = SAMPLE.split('\n').slice(0, 5).join('\n')
    const p = parseStreamLog(partial)
    expect(p.finished).toBe(false)
    expect(p.finalText).toBeNull()
    expect(p.sessionId).toBe('abc-123') // from init
  })

  it('tolerates a truncated trailing line (tail read)', () => {
    const truncated = SAMPLE + '\n{"type":"resu'
    const p = parseStreamLog(truncated)
    expect(p.finished).toBe(true) // the good result line still parsed
  })

  it('flags is_error from an error result', () => {
    const errLog = JSON.stringify({
      type: 'result',
      subtype: 'error',
      is_error: true,
      result: 'boom',
      session_id: 'x'
    })
    expect(parseStreamLog(errLog).isError).toBe(true)
  })
})

describe('extractStreamMeta', () => {
  it('returns just the metadata slice', () => {
    const m = extractStreamMeta(SAMPLE)
    expect(m).toEqual({
      sessionId: 'abc-123',
      model: 'claude-opus-4-8',
      costUsd: 0.1823,
      durationMs: 134000,
      numTurns: 4,
      isError: false,
      toolUses: 2
    })
  })
})

describe('formatCost', () => {
  it('formats normal, tiny, and null costs', () => {
    expect(formatCost(0.18)).toBe('$0.18')
    expect(formatCost(1.2)).toBe('$1.20')
    expect(formatCost(0.004)).toBe('<$0.01')
    expect(formatCost(null)).toBe('—')
  })
})

describe('formatDuration', () => {
  it('formats seconds, minutes, hours', () => {
    expect(formatDuration(45000)).toBe('45s')
    expect(formatDuration(134000)).toBe('2m 14s')
    expect(formatDuration(120000)).toBe('2m')
    expect(formatDuration(3_780_000)).toBe('1h 3m')
    expect(formatDuration(null)).toBe('—')
  })
})
