import { useState, useEffect, useMemo } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import { XIcon } from '../../assets/icons/AppIcons'
import { GlassDiv } from '../ui/GlassDiv'
import { formatRunTime } from './format'
import { useRunLog } from './useRunLog'
import { useContinueSession } from './useContinueSession'
import { ReceiptCard } from './sections/ReceiptCard'
import { EnhancedPromptDisclosure } from './sections/EnhancedPromptDisclosure'
import { FollowupChips } from './sections/FollowupChips'
import { ContinuePanel } from './sections/ContinuePanel'
import { ReportBody, type ViewMode } from './sections/ReportBody'
import { OtherRunsList } from './sections/OtherRunsList'
import { ReportCtaBar } from './sections/ReportCtaBar'
import './run-report.css'

interface RunReportViewProps {
  agent: MonitoringAgent
  initialScheduledFor: number
  onClose: () => void
}

export function RunReportView({
  agent,
  initialScheduledFor,
  onClose
}: RunReportViewProps): React.JSX.Element {
  const [selected, setSelected] = useState(initialScheduledFor)
  const [mode, setMode] = useState<ViewMode>('report')

  const {
    log,
    finalText,
    transcript,
    loading,
    report,
    diffEntries,
    isRunning,
    isFailed,
    isEnhancing
  } = useRunLog(agent, selected)

  const {
    continueOpen,
    continuePrompt,
    setContinuePrompt,
    closeContinue,
    handleStartContinue,
    handlePickFollowup,
    handleSubmitContinue
  } = useContinueSession({ agent, selected, setSelected, log, report })

  // While a run streams it has no report yet — show the live activity. Once
  // it finishes, snap to the rendered report.
  useEffect(() => {
    setMode(log && log.finishedAt == null ? 'activity' : 'report')
  }, [selected, log?.finishedAt])

  const otherRuns = useMemo(
    () =>
      [...agent.executionLog]
        .filter((l) => l.scheduledFor !== selected)
        .sort((a, b) => b.startedAt - a.startedAt),
    [agent.executionLog, selected]
  )

  const canContinue = !!log?.sessionId && !isRunning
  const bodyText = mode === 'report' ? finalText : transcript
  const followups = report?.followups.length ? report.followups : report?.next ? [report.next] : []

  return (
    <div className="report-view">
      <GlassDiv className="report-view-close" role="button" tabIndex={0} onClick={onClose}>
        <XIcon size={18} />
      </GlassDiv>

      <header className="report-view-header">
        <h2 className="report-view-title">{agent.title}</h2>
        <div className="report-view-meta">
          {log && <span className="report-view-meta-time">{formatRunTime(log.startedAt)}</span>}
          {log?.resumedFrom != null && <span className="report-view-resumed">↻ continued</span>}
          {log?.model && <span className="report-view-pid">{log.model}</span>}
        </div>
      </header>

      <div className="report-view-body">
        <ReceiptCard
          log={log}
          report={report}
          diffEntries={diffEntries}
          isRunning={isRunning}
          isFailed={isFailed}
          isEnhancing={isEnhancing}
        />

        {log?.enhancedPrompt && (
          <EnhancedPromptDisclosure rawPrompt={agent.prompt} enhancedPrompt={log.enhancedPrompt} />
        )}

        {followups.length > 0 && !isRunning && (
          <FollowupChips
            followups={followups}
            canContinue={canContinue}
            onPick={handlePickFollowup}
          />
        )}

        {(report?.next || canContinue) && (
          <ContinuePanel
            open={continueOpen}
            prompt={continuePrompt}
            canContinue={canContinue}
            onStart={handleStartContinue}
            onCancel={closeContinue}
            onPromptChange={setContinuePrompt}
            onSubmit={handleSubmitContinue}
          />
        )}

        <ReportBody
          mode={mode}
          onModeChange={setMode}
          bodyText={bodyText}
          loading={loading}
          isRunning={isRunning}
          error={log?.error}
        />
      </div>

      {otherRuns.length > 0 && <OtherRunsList runs={otherRuns} onSelect={setSelected} />}

      <ReportCtaBar agentId={agent.id} scheduledFor={selected} cwd={agent.cwd} />
    </div>
  )
}
