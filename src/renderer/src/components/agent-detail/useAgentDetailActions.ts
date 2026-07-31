import { useState, useCallback } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import { AgentStatus } from '../../../../shared/enums'
import { computeScheduledTime } from '../schedule/schedule-utils'
import type { ScheduleData } from '../schedule/schedule-utils'
import type { PromptEditorHandle } from '../shared/PromptEditor'

interface AgentDetailActionsArgs {
  agent: MonitoringAgent | null
  titleText: string
  cwd: string
  model: string | null
  effort: string | null
  schedule: ScheduleData
  promptRef: React.RefObject<PromptEditorHandle | null>
  setScheduleOpen: (open: boolean) => void
  onClose: () => void
  onOpenChat: (agentId: string, agent?: MonitoringAgent) => void
}

interface AgentDetailActions {
  scheduling: boolean
  starting: boolean
  hasSession: boolean
  isRunning: boolean
  handleConfirmSchedule: () => Promise<void>
  handlePrimary: () => Promise<void>
}

export function useAgentDetailActions({
  agent,
  titleText,
  cwd,
  model,
  effort,
  schedule,
  promptRef,
  setScheduleOpen,
  onClose,
  onOpenChat
}: AgentDetailActionsArgs): AgentDetailActions {
  const [scheduling, setScheduling] = useState(false)
  const [starting, setStarting] = useState(false)

  // Once a task has run it has a session — the conversation IS the task, so
  // the primary action becomes "Open chat". sessionId persists in tasks.json.
  const hasSession = !!agent?.sessionId
  const isRunning = !!agent && agent.executionLog.some((l) => l.finishedAt == null && !l.error)

  /** Title / prompt / directory / model edits, applied before any run or schedule. */
  const buildEditsPatch = useCallback((): Partial<MonitoringAgent> => {
    if (!agent) return {}
    const patch: Partial<MonitoringAgent> = {}
    const nextPrompt = promptRef.current?.getText() ?? agent.prompt
    if (titleText !== agent.title) patch.title = titleText.trim() || agent.title
    if (nextPrompt !== agent.prompt) patch.prompt = nextPrompt
    if (cwd !== agent.cwd) patch.cwd = cwd
    if (model !== (agent.model ?? null)) patch.model = model
    if (effort !== (agent.effort ?? null)) patch.effort = effort
    return patch
  }, [agent, promptRef, titleText, cwd, model, effort])

  const handleConfirmSchedule = useCallback(async () => {
    setScheduling(true)
    try {
      const next = computeScheduledTime(schedule)
      const scheduleDays = schedule.mode === 'once' ? [] : schedule.days
      const oneShot = schedule.mode === 'once'
      if (agent) {
        await window.api.updateAgent(agent.id, {
          ...buildEditsPatch(),
          scheduledTime: next,
          startTimestamp: next,
          scheduleDays,
          oneShot,
          skippedOccurrences: [],
          // Scheduling an already-completed task revives it — the session
          // continues where it left off at the new time.
          finalTimestamp: null,
          status: AgentStatus.Active
        })
        setScheduleOpen(false)
      } else {
        await window.api.createAgent({
          title: titleText.trim(),
          prompt: promptRef.current?.getText() ?? '',
          cwd,
          scheduledTime: next,
          scheduleDays,
          oneShot,
          model,
          effort
        })
        setScheduleOpen(false)
        onClose()
      }
    } finally {
      setScheduling(false)
    }
  }, [
    agent,
    schedule,
    buildEditsPatch,
    setScheduleOpen,
    promptRef,
    titleText,
    cwd,
    model,
    effort,
    onClose
  ])

  const handlePrimary = useCallback(async () => {
    // Session exists (running or not): save pending edits and open the chat, no new run.
    if (agent && (hasSession || isRunning)) {
      const patch = buildEditsPatch()
      if (Object.keys(patch).length > 0) {
        await window.api.updateAgent(agent.id, patch)
      }
      onOpenChat(agent.id)
      return
    }
    setStarting(true)
    try {
      if (agent) {
        const patch = buildEditsPatch()
        if (Object.keys(patch).length > 0) {
          await window.api.updateAgent(agent.id, patch)
        }
        await window.api.runAgentNow(agent.id)
        onOpenChat(agent.id)
      } else {
        const result = await window.api.createAgent({
          title: titleText.trim(),
          prompt: promptRef.current?.getText() ?? '',
          cwd,
          scheduledTime: Date.now(),
          scheduleDays: [],
          oneShot: true,
          model,
          effort
        })
        if (result.success && result.agentId) {
          await window.api.runAgentNow(result.agentId)
          onOpenChat(result.agentId, result.agent)
        }
      }
    } finally {
      setStarting(false)
    }
  }, [
    agent,
    hasSession,
    isRunning,
    buildEditsPatch,
    onOpenChat,
    promptRef,
    titleText,
    cwd,
    model,
    effort
  ])

  return { scheduling, starting, hasSession, isRunning, handleConfirmSchedule, handlePrimary }
}
