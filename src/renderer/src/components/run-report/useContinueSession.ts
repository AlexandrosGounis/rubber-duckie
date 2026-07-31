import { useState, useCallback, useEffect } from 'react'
import type { MonitoringAgent, AgentExecutionLog } from '../../../../shared/agent-types'
import type { ParsedReport } from '../../../../shared/run-report'

interface ContinueSession {
  continueOpen: boolean
  continuePrompt: string
  setContinuePrompt: (value: string) => void
  closeContinue: () => void
  handleStartContinue: () => void
  handlePickFollowup: (followup: string) => void
  handleSubmitContinue: () => void
}

export function useContinueSession({
  agent,
  selected,
  setSelected,
  log,
  report
}: {
  agent: MonitoringAgent
  selected: number
  setSelected: (scheduledFor: number) => void
  log: AgentExecutionLog | undefined
  report: ParsedReport | null
}): ContinueSession {
  const [continueOpen, setContinueOpen] = useState(false)
  const [continuePrompt, setContinuePrompt] = useState('')
  const [pendingContinueFrom, setPendingContinueFrom] = useState<number | null>(null)

  useEffect(() => {
    setContinueOpen(false)
  }, [selected])

  // When a "continue" run we kicked off appears in the log, jump to it so
  // the user watches the new work stream live.
  useEffect(() => {
    if (pendingContinueFrom == null) return
    const fresh = agent.executionLog.find((l) => l.resumedFrom === pendingContinueFrom)
    if (fresh) {
      setSelected(fresh.scheduledFor)
      setPendingContinueFrom(null)
    }
  }, [agent.executionLog, pendingContinueFrom, setSelected])

  const handleStartContinue = useCallback(() => {
    setContinuePrompt(report?.next ?? report?.followups[0] ?? '')
    setContinueOpen(true)
  }, [report])

  const handlePickFollowup = useCallback((followup: string) => {
    setContinuePrompt(followup)
    setContinueOpen(true)
  }, [])

  const handleSubmitContinue = useCallback(() => {
    const prompt = continuePrompt.trim()
    if (!prompt || !log?.sessionId) return
    window.api.continueRun({ agentId: agent.id, scheduledFor: selected, prompt })
    setPendingContinueFrom(selected)
    setContinueOpen(false)
    setContinuePrompt('')
  }, [continuePrompt, log?.sessionId, agent.id, selected])

  const closeContinue = useCallback(() => {
    setContinueOpen(false)
  }, [])

  return {
    continueOpen,
    continuePrompt,
    setContinuePrompt,
    closeContinue,
    handleStartContinue,
    handlePickFollowup,
    handleSubmitContinue
  }
}
