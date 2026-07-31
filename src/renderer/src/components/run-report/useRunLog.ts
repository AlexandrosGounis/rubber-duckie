import { useState, useCallback, useEffect, useMemo } from 'react'
import type { MonitoringAgent, AgentExecutionLog } from '../../../../shared/agent-types'
import {
  parseRunReport,
  parseDiffStat,
  type ParsedReport,
  type DiffStatEntry
} from '../../../../shared/run-report'

interface RunLogState {
  log: AgentExecutionLog | undefined
  finalText: string | null
  transcript: string
  loading: boolean
  report: ParsedReport | null
  diffEntries: DiffStatEntry[]
  isRunning: boolean
  isFailed: boolean
  isEnhancing: boolean
}

export function useRunLog(agent: MonitoringAgent, selected: number): RunLogState {
  const [finalText, setFinalText] = useState<string | null>(null)
  const [transcript, setTranscript] = useState('')
  const [loading, setLoading] = useState(false)
  const [diffStat, setDiffStat] = useState<string | null>(null)

  const log = useMemo(
    () => agent.executionLog.find((l) => l.scheduledFor === selected),
    [agent.executionLog, selected]
  )

  const fetchLog = useCallback(async () => {
    if (!log) return
    setLoading(true)
    try {
      const result = await window.api.readRunLog({
        agentId: agent.id,
        scheduledFor: selected
      })
      if (result.exists) {
        setFinalText(result.finalText)
        setTranscript(result.transcript)
      } else {
        setFinalText(null)
        setTranscript('')
      }
    } finally {
      setLoading(false)
    }
  }, [agent.id, selected, log])

  const fetchDiff = useCallback(async () => {
    if (!log) return
    try {
      const result = await window.api.readRunDiff({
        agentId: agent.id,
        scheduledFor: selected
      })
      setDiffStat(result.exists ? result.stat : null)
    } catch {
      setDiffStat(null)
    }
  }, [agent.id, selected, log])

  // Live update while the selected run is in-flight.
  useEffect(() => {
    fetchLog()
    if (!log || log.finishedAt != null) return
    const id = setInterval(fetchLog, 1500)
    return () => clearInterval(id)
  }, [fetchLog, log?.finishedAt])

  // Diff sidecar is only written after the run finishes.
  useEffect(() => {
    if (!log) return
    if (log.finishedAt == null) {
      setDiffStat(null)
      return
    }
    fetchDiff()
  }, [fetchDiff, log?.finishedAt])

  // Reset when switching runs.
  useEffect(() => {
    setFinalText(null)
    setTranscript('')
    setDiffStat(null)
  }, [selected])

  const report: ParsedReport | null = useMemo(
    () => (finalText ? parseRunReport(finalText) : null),
    [finalText]
  )

  const diffEntries: DiffStatEntry[] = useMemo(
    () => (diffStat ? parseDiffStat(diffStat) : []),
    [diffStat]
  )

  const isFailed = !!log?.error || (log?.exitCode != null && log.exitCode !== 0)
  const isRunning = !!log && log.finishedAt == null
  // Before the detached claude process exists (no pid) the run is in its
  // pre-flight enhancement pass.
  const isEnhancing = !!log && log.finishedAt == null && log.pid == null && !log.error

  return {
    log,
    finalText,
    transcript,
    loading,
    report,
    diffEntries,
    isRunning,
    isFailed,
    isEnhancing
  }
}
