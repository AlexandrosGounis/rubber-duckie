import { describe, it, expect } from 'vitest'
import { parseRunReport, parseDiffStat, effectiveScore } from '../src/shared/run-report'

describe('parseRunReport', () => {
  it('parses a well-formed DONE block', () => {
    const log = `Did the work blah blah.

\`\`\`nous-report
verdict: DONE
confidence: high
summary: Added the foo helper and wired it up.
changed:
  - src/foo.ts
  - tests/foo.test.ts
\`\`\`
`
    const r = parseRunReport(log)
    expect(r).not.toBeNull()
    expect(r!.verdict).toBe('DONE')
    expect(r!.confidence).toBe('high')
    expect(r!.summary).toBe('Added the foo helper and wired it up.')
    expect(r!.changed).toEqual(['src/foo.ts', 'tests/foo.test.ts'])
    expect(r!.next).toBeNull()
  })

  it('parses PARTIAL with a next: line', () => {
    const log = `\`\`\`nous-report
verdict: PARTIAL
confidence: medium
summary: Got two of the three tests passing.
changed:
  - src/foo.ts
next: Investigate why test three fails — likely the date parser.
\`\`\``
    const r = parseRunReport(log)
    expect(r!.verdict).toBe('PARTIAL')
    expect(r!.next).toMatch(/test three/)
  })

  it('returns null when no block is present', () => {
    expect(parseRunReport('just a regular log with no fence')).toBeNull()
  })

  it('returns null on a malformed block missing verdict', () => {
    const log = '```nous-report\nsummary: oops\n```'
    expect(parseRunReport(log)).toBeNull()
  })

  it('picks the LAST block when multiple are present', () => {
    const log = `\`\`\`nous-report
verdict: PARTIAL
summary: first attempt
\`\`\`

then more work happened

\`\`\`nous-report
verdict: DONE
summary: second attempt
\`\`\``
    const r = parseRunReport(log)
    expect(r!.verdict).toBe('DONE')
    expect(r!.summary).toBe('second attempt')
  })

  it('tolerates inline changed: [a, b] form', () => {
    const log = `\`\`\`nous-report
verdict: DONE
changed: [src/a.ts, "src/b.ts"]
\`\`\``
    const r = parseRunReport(log)
    expect(r!.changed).toEqual(['src/a.ts', 'src/b.ts'])
  })

  it('tolerates changed: [] for no-op runs', () => {
    const log = `\`\`\`nous-report
verdict: DONE
changed: []
\`\`\``
    const r = parseRunReport(log)
    expect(r!.changed).toEqual([])
  })

  it('lower-cases verdict input but rejects unknown verdicts', () => {
    const goodLower = '```nous-report\nverdict: done\n```'
    expect(parseRunReport(goodLower)!.verdict).toBe('DONE')
    const bad = '```nous-report\nverdict: maybe\n```'
    expect(parseRunReport(bad)).toBeNull()
  })

  it('strips quotes from summary/next values', () => {
    const log = `\`\`\`nous-report
verdict: PARTIAL
summary: "quoted summary"
next: 'try again with X'
\`\`\``
    const r = parseRunReport(log)
    expect(r!.summary).toBe('quoted summary')
    expect(r!.next).toBe('try again with X')
  })

  it('parses score and followups from the new contract', () => {
    const log = `\`\`\`nous-report
verdict: DONE
score: 8
summary: Shipped the feature with tests passing.
changed:
  - src/foo.ts
followups:
  - Add an e2e test for the happy path
  - Wire the metric into the dashboard
\`\`\``
    const r = parseRunReport(log)
    expect(r!.score).toBe(8)
    expect(r!.followups).toEqual([
      'Add an e2e test for the happy path',
      'Wire the metric into the dashboard'
    ])
  })

  it('normalizes score forms like 7/10 and clamps out-of-range values', () => {
    expect(parseRunReport('```nous-report\nverdict: DONE\nscore: 7/10\n```')!.score).toBe(7)
    expect(parseRunReport('```nous-report\nverdict: DONE\nscore: 23\n```')!.score).toBe(10)
    expect(parseRunReport('```nous-report\nverdict: DONE\nscore: banana\n```')!.score).toBeNull()
  })

  it('keeps changed and followups lists separate', () => {
    const log = `\`\`\`nous-report
verdict: PARTIAL
changed:
  - src/a.ts
followups:
  - finish the refactor
\`\`\``
    const r = parseRunReport(log)
    expect(r!.changed).toEqual(['src/a.ts'])
    expect(r!.followups).toEqual(['finish the refactor'])
  })
})

describe('effectiveScore', () => {
  const base = {
    verdict: 'DONE' as const,
    confidence: null,
    score: null,
    summary: null,
    changed: [],
    followups: [],
    next: null
  }

  it('prefers the explicit score', () => {
    expect(effectiveScore({ ...base, score: 4, confidence: 'high' })).toBe(4)
  })

  it('maps legacy confidence words when score is absent', () => {
    expect(effectiveScore({ ...base, confidence: 'high' })).toBe(9)
    expect(effectiveScore({ ...base, confidence: 'medium' })).toBe(6)
    expect(effectiveScore({ ...base, confidence: 'low' })).toBe(3)
  })

  it('returns null when neither is present', () => {
    expect(effectiveScore(base)).toBeNull()
  })
})

describe('parseDiffStat', () => {
  it('parses a typical multi-file stat', () => {
    const stat = ` src/foo.ts        | 12 +++++-------
 tests/foo.test.ts |  4 ++++
 2 files changed, 9 insertions(+), 7 deletions(-)`
    const entries = parseDiffStat(stat)
    expect(entries).toHaveLength(2)
    expect(entries[0]).toEqual({ path: 'src/foo.ts', insertions: 5, deletions: 7 })
    expect(entries[1]).toEqual({ path: 'tests/foo.test.ts', insertions: 4, deletions: 0 })
  })

  it('skips binary marker entries gracefully', () => {
    const stat = ' assets/logo.png | Bin 0 -> 1234 bytes'
    const entries = parseDiffStat(stat)
    expect(entries).toEqual([{ path: 'assets/logo.png', insertions: 0, deletions: 0 }])
  })

  it('returns empty for empty input', () => {
    expect(parseDiffStat('')).toEqual([])
  })
})
