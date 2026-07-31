import { useState, useEffect, useRef } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import type { ScheduleData } from '../schedule/schedule-utils'
import { AgentDetailHeader } from './AgentDetailHeader'
import { AgentDetailActions } from './AgentDetailActions'
import { scheduleFromAgent } from './scheduleFromAgent'
import { useAgentDetailActions } from './useAgentDetailActions'
import { XIcon } from '../../assets/icons/AppIcons'
import { GlassDiv } from '../ui/GlassDiv'
import { PromptEditor, type PromptEditorHandle } from '../shared/PromptEditor'
import { ModelEffortPicker } from '../shared/ModelEffortPicker'
import { DirectoryPicker } from '../shared/DirectoryPicker'
import './agent-detail.css'
import '../schedule/schedule.css'

interface AgentDetailViewProps {
  /** The task being edited — or null to create a new one (created on schedule/run). */
  agent: MonitoringAgent | null
  selectedEventId?: string | null
  /** Edit mode only — hidden while creating. */
  onDelete?: () => void
  onClose: () => void
  /** Open the chat for a task that is now running (just-created or existing). */
  onOpenChat: (agentId: string, agent?: MonitoringAgent) => void
}

export function AgentDetailView({
  agent,
  onDelete,
  onClose,
  onOpenChat
}: AgentDetailViewProps): React.JSX.Element {
  const [titleText, setTitleText] = useState(agent?.title ?? '')
  const [cwd, setCwd] = useState(agent?.cwd ?? '')
  const [model, setModel] = useState<string | null>(agent?.model ?? null)
  const [effort, setEffort] = useState<string | null>(agent?.effort ?? null)
  const [schedule, setSchedule] = useState<ScheduleData>(scheduleFromAgent(agent))
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [promptEmpty, setPromptEmpty] = useState(!agent?.prompt?.trim())

  const promptRef = useRef<PromptEditorHandle>(null)

  useEffect(() => {
    setTitleText(agent?.title ?? '')
    setCwd(agent?.cwd ?? '')
    setModel(agent?.model ?? null)
    setEffort(agent?.effort ?? null)
    setSchedule(scheduleFromAgent(agent))
    setPromptEmpty(!agent?.prompt?.trim())
    // The PromptEditor itself remounts via its key below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent?.id])

  // New tasks start in the user's default working directory.
  useEffect(() => {
    if (agent) return
    window.api.getConfig().then((cfg) => {
      const fallback = cfg.defaultCwd
      if (fallback) setCwd((prev) => prev || fallback)
    })
  }, [agent])

  const { scheduling, starting, hasSession, isRunning, handleConfirmSchedule, handlePrimary } =
    useAgentDetailActions({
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
    })

  const canSubmit = !promptEmpty
  const openChatMode = hasSession || isRunning

  return (
    <div className="agent-detail">
      <GlassDiv className="agent-detail-close" role="button" tabIndex={0} onClick={onClose}>
        <XIcon size={18} />
      </GlassDiv>
      <div className="agent-detail-content">
        <AgentDetailHeader agent={agent} titleText={titleText} onTitleChange={setTitleText} />

        <div className="detail-field">
          <div className="detail-field-head">
            <label className="detail-field-label">Prompt</label>
            <ModelEffortPicker
              model={model}
              effort={effort}
              onChange={(next) => {
                setModel(next.model)
                setEffort(next.effort)
              }}
            />
          </div>
          <PromptEditor
            key={agent?.id ?? 'new-task'}
            ref={promptRef}
            className="prompt-editor--detail"
            initialText={agent?.prompt ?? ''}
            placeholder="What should Claude do? Drop or paste images to attach them."
            onEmptyChange={setPromptEmpty}
          />
        </div>

        {!openChatMode && (
          <div className="detail-field">
            <label className="detail-field-label">Directory</label>
            <DirectoryPicker value={cwd} onChange={setCwd} />
          </div>
        )}

        <AgentDetailActions
          agent={agent}
          onDelete={onDelete}
          schedule={schedule}
          onScheduleChange={setSchedule}
          scheduleOpen={scheduleOpen}
          setScheduleOpen={setScheduleOpen}
          scheduling={scheduling}
          canSubmit={canSubmit}
          openChatMode={openChatMode}
          starting={starting}
          onConfirmSchedule={handleConfirmSchedule}
          onPrimary={handlePrimary}
        />
      </div>
    </div>
  )
}
