import type { AgentExecutionLog } from '../../../../shared/agent-types'

export function formatRunTime(ts: number): string {
  return new Date(ts).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

export function classifyExit(log: AgentExecutionLog): { cls: string; label: string } {
  if (log.error) return { cls: 'fail', label: 'Error' }
  if (log.finishedAt == null) return { cls: 'pending', label: 'Running' }
  if (log.exitCode === 0) return { cls: 'ok', label: 'Done' }
  if (log.exitCode == null) return { cls: 'fail', label: 'Unknown exit' }
  return { cls: 'fail', label: `Exit ${log.exitCode}` }
}
