export type Verdict = 'DONE' | 'PARTIAL' | 'BLOCKED'
export type Confidence = 'high' | 'medium' | 'low'

export interface ParsedReport {
  verdict: Verdict | null
  confidence: Confidence | null
  /** Self-graded confidence, 0–10. Null when the block predates the score contract. */
  score: number | null
  summary: string | null
  changed: string[]
  /** Suggested follow-up tasks (newest contract); `next` is the legacy single-item form. */
  followups: string[]
  next: string | null
}

/**
 * The 0–10 number the score circle renders. Prefers the explicit `score:`,
 * falls back to mapping the legacy `confidence:` word so old runs still get
 * a circled grade.
 */
export function effectiveScore(report: ParsedReport): number | null {
  if (report.score != null) return report.score
  if (report.confidence === 'high') return 9
  if (report.confidence === 'medium') return 6
  if (report.confidence === 'low') return 3
  return null
}
