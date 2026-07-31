import { useEffect, useRef } from 'react'
import type { LogLine, Pending, Phase } from './useComputerUseRun'

interface RunViewProps {
  phase: Phase
  lines: LogLine[]
  pending: Pending | null
  trace: string[]
  showTrace: boolean
  onToggleTrace: () => void
  copied: boolean
  onCopyTrace: () => void
  onStop: () => void
  onNewTask: () => void
}

export function RunView({
  phase,
  lines,
  pending,
  trace,
  showTrace,
  onToggleTrace,
  copied,
  onCopyTrace,
  onStop,
  onNewTask
}: RunViewProps): React.JSX.Element {
  const logRef = useRef<HTMLDivElement>(null)
  const traceRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [lines])

  useEffect(() => {
    if (traceRef.current) traceRef.current.scrollTop = traceRef.current.scrollHeight
  }, [trace, showTrace])

  return (
    <>
      <div className="cu-log" ref={logRef}>
        {lines.map((l) => (
          <div key={l.id} className={`cu-line cu-line--${l.kind}`}>
            <span className="cu-line-text">{l.text}</span>
            {l.sub && <span className="cu-line-sub">{l.sub}</span>}
          </div>
        ))}
        {lines.length === 0 && <div className="cu-line cu-line--sys">Starting…</div>}
      </div>

      {pending && (
        <div className="cu-ask-hint">
          <span className="cu-ask-icon">?</span>
          Claude is asking a question — answer it in the floating panel at the top of your screen ↑
        </div>
      )}

      <div className="cu-diag">
        <button className="cu-diag-toggle" onClick={onToggleTrace}>
          {showTrace ? '▾ Diagnostics' : '▸ Diagnostics'}
          <span className="cu-diag-count">{trace.length} lines</span>
        </button>
        {showTrace && (
          <>
            <textarea
              className="cu-diag-text"
              ref={traceRef}
              readOnly
              value={trace.join('\n')}
              spellCheck={false}
            />
            <button className="cu-diag-copy" onClick={onCopyTrace} disabled={!trace.length}>
              {copied ? 'Copied ✓' : 'Copy all'}
            </button>
          </>
        )}
      </div>

      <div className="cu-actions">
        {phase === 'running' ? (
          <button className="cu-stop" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button className="cu-go" onClick={onNewTask}>
            New task
          </button>
        )}
      </div>
    </>
  )
}
