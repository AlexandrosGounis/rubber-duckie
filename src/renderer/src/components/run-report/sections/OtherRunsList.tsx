import type { AgentExecutionLog } from '../../../../../shared/agent-types'
import { classifyExit, formatRunTime } from '../format'

export function OtherRunsList({
  runs,
  onSelect
}: {
  runs: AgentExecutionLog[]
  onSelect: (scheduledFor: number) => void
}): React.JSX.Element {
  return (
    <div className="report-other-runs">
      <h3 className="report-other-runs-title">Other runs</h3>
      <ul className="report-other-runs-list">
        {runs.slice(0, 20).map((other) => {
          const cls = classifyExit(other)
          return (
            <li
              key={other.scheduledFor}
              className="report-other-run-row"
              onClick={() => onSelect(other.scheduledFor)}
            >
              <span className="report-other-run-time">
                {other.resumedFrom != null && '↻ '}
                {formatRunTime(other.startedAt)}
              </span>
              <span className={`report-view-exit ${cls.cls}`}>{cls.label}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
