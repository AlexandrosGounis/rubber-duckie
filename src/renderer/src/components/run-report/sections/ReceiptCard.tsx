import type { AgentExecutionLog } from '../../../../../shared/agent-types'
import {
  effectiveScore,
  type ParsedReport,
  type DiffStatEntry
} from '../../../../../shared/run-report'
import { formatCost, formatDuration } from '../../../../../shared/stream-log'
import { ScoreCircle } from '../ScoreCircle'

export function ReceiptCard({
  log,
  report,
  diffEntries,
  isRunning,
  isFailed,
  isEnhancing
}: {
  log: AgentExecutionLog | undefined
  report: ParsedReport | null
  diffEntries: DiffStatEntry[]
  isRunning: boolean
  isFailed: boolean
  isEnhancing: boolean
}): React.JSX.Element {
  const verdict = report?.verdict ?? null
  const status = statusFor({ verdict, isRunning, isFailed })
  const score = report ? effectiveScore(report) : null

  const totalInserts = diffEntries.reduce((n, e) => n + e.insertions, 0)
  const totalDeletes = diffEntries.reduce((n, e) => n + e.deletions, 0)

  const durationMs =
    log?.durationMs ??
    (log?.finishedAt != null && log?.startedAt != null ? log.finishedAt - log.startedAt : null)

  const tiles: Array<{ icon: string; value: string; key: string }> = []
  if (durationMs != null) tiles.push({ key: 'dur', icon: '⏱', value: formatDuration(durationMs) })
  if (log?.costUsd != null) tiles.push({ key: 'cost', icon: '💰', value: formatCost(log.costUsd) })
  if (log?.numTurns != null)
    tiles.push({ key: 'turns', icon: '🔄', value: `${log.numTurns} turns` })
  if (diffEntries.length > 0)
    tiles.push({
      key: 'files',
      icon: '📝',
      value: `${diffEntries.length} file${diffEntries.length === 1 ? '' : 's'}`
    })
  if (log?.toolUses != null && log.toolUses > 0)
    tiles.push({ key: 'tools', icon: '🔧', value: `${log.toolUses} tools` })

  return (
    <div className={`report-receipt ${status.cls}`}>
      <div className="report-receipt-head">
        <span className={`report-receipt-badge ${status.cls}`}>{status.glyph}</span>
        <div className="report-receipt-head-text">
          <div className="report-receipt-status-row">
            <span className="report-receipt-status">{status.label}</span>
            {diffEntries.length > 0 && (
              <span className="report-hero-diff-summary">
                <span className="report-diff-plus">+{totalInserts}</span>{' '}
                <span className="report-diff-minus">−{totalDeletes}</span>
              </span>
            )}
          </div>
          {report?.summary ? (
            <p className="report-receipt-summary">{report.summary}</p>
          ) : isEnhancing ? (
            <p className="report-receipt-summary report-receipt-summary-muted">
              ✨ Claude is sharpening your prompt…
            </p>
          ) : isRunning ? (
            <p className="report-receipt-summary report-receipt-summary-muted">
              Rubber Duckie is working…
            </p>
          ) : isFailed && log?.error ? (
            <p className="report-receipt-summary report-receipt-summary-muted">{log.error}</p>
          ) : null}
        </div>
        {score != null && !isRunning && <ScoreCircle score={score} />}
      </div>

      {tiles.length > 0 && (
        <div className="report-stat-tiles">
          {tiles.map((t) => (
            <div key={t.key} className="report-stat-tile">
              <span className="report-stat-icon">{t.icon}</span>
              <span className="report-stat-value">{t.value}</span>
            </div>
          ))}
        </div>
      )}

      {diffEntries.length > 0 && (
        <ul className="report-hero-files">
          {diffEntries.slice(0, 10).map((e) => (
            <li key={e.path} className="report-hero-file-row">
              <span className="report-hero-file-path">{e.path}</span>
              <span className="report-hero-file-counts">
                {e.insertions > 0 && <span className="report-diff-plus">+{e.insertions}</span>}
                {e.deletions > 0 && <span className="report-diff-minus">−{e.deletions}</span>}
              </span>
            </li>
          ))}
          {diffEntries.length > 10 && (
            <li className="report-hero-file-more">and {diffEntries.length - 10} more…</li>
          )}
        </ul>
      )}
    </div>
  )
}

function statusFor({
  verdict,
  isRunning,
  isFailed
}: {
  verdict: string | null
  isRunning: boolean
  isFailed: boolean
}): { cls: string; glyph: string; label: string } {
  if (isRunning) return { cls: 'running', glyph: '•••', label: 'Working…' }
  if (verdict === 'DONE') return { cls: 'done', glyph: '✓', label: 'Done' }
  if (verdict === 'PARTIAL') return { cls: 'partial', glyph: '◑', label: 'Partial' }
  if (verdict === 'BLOCKED') return { cls: 'blocked', glyph: '✕', label: 'Blocked' }
  if (isFailed) return { cls: 'blocked', glyph: '✕', label: 'Failed' }
  return { cls: 'done', glyph: '✓', label: 'Finished' }
}
