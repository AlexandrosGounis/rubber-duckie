import { MarkdownReport } from '../MarkdownReport'

export type ViewMode = 'report' | 'activity'

export function ReportBody({
  mode,
  onModeChange,
  bodyText,
  loading,
  isRunning,
  error
}: {
  mode: ViewMode
  onModeChange: (mode: ViewMode) => void
  bodyText: string | null
  loading: boolean
  isRunning: boolean
  error: string | undefined
}): React.JSX.Element {
  return (
    <>
      <div className="report-toolbar">
        <div className="report-mode-toggle">
          <button
            type="button"
            className={mode === 'report' ? 'selected' : ''}
            onClick={() => onModeChange('report')}
          >
            Report
          </button>
          <button
            type="button"
            className={mode === 'activity' ? 'selected' : ''}
            onClick={() => onModeChange('activity')}
          >
            Activity
          </button>
        </div>
        <div className="report-actions">
          {isRunning && <span className="report-live-dot">● live</span>}
        </div>
      </div>

      {loading && bodyText == null ? (
        <div className="run-history-log-empty">Loading…</div>
      ) : !bodyText ? (
        <div className="run-history-log-empty">
          {isRunning ? 'Waiting for output…' : error ? error : 'No output captured.'}
        </div>
      ) : mode === 'report' ? (
        <MarkdownReport content={bodyText} />
      ) : (
        <pre className="markdown-report-raw">{bodyText}</pre>
      )}
    </>
  )
}
