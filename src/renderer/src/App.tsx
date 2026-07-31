import { useState, useEffect, useCallback, useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { TimelineSidebar } from './components/timeline-sidebar/TimelineSidebar'
import { EventFeed } from './components/feed/EventFeed'
import { AgentDetailView } from './components/agent-detail/AgentDetailView'
import { ChatDetailView } from './components/chat-detail/ChatDetailView'
import { RunReportView } from './components/run-report/RunReportView'
import { Settings } from './components/settings/Settings'
import { ComputerUseOverlay } from './components/computer-use/ComputerUseOverlay'
import { SettingsIcon } from './assets/icons/AppIcons'
import { GlassDiv } from './components/ui/GlassDiv'
import { extractAgentId, extractScheduledFor } from './utils/timeline'
import { useKeyboard } from './hooks/useKeyboard'
import type { MonitoringAgent } from '../../shared/agent-types'

function App(): React.JSX.Element {
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const [scrollTrigger, setScrollTrigger] = useState(0)
  const [agents, setAgents] = useState<MonitoringAgent[]>([])
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportAgentId, setReportAgentId] = useState<string | null>(null)
  const [reportScheduledFor, setReportScheduledFor] = useState<number | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [computerOpen, setComputerOpen] = useState(false)

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) || null,
    [agents, selectedAgentId]
  )

  // A file dropped outside a prompt area must never navigate the window.
  useEffect(() => {
    const prevent = (e: DragEvent): void => e.preventDefault()
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

  useEffect(() => {
    window.api.getAgents().then(setAgents)
  }, [])

  useEffect(() => {
    return window.api.onAgentsUpdated((next) => setAgents(next as MonitoringAgent[]))
  }, [])

  const handleAddAgent = useCallback(() => setCreateOpen(true), [])

  const handleCloseCreate = useCallback(() => setCreateOpen(false), [])
  const handleToggleSettings = useCallback(() => setSettingsOpen((v) => !v), [])

  const handleSidebarSelect = useCallback((eventId: string) => {
    setSelectedEventId(eventId)
    setScrollTrigger((n) => n + 1)
  }, [])

  const handleFeedSelect = useCallback((eventId: string) => {
    setSelectedEventId(eventId)
    setSelectedAgentId(extractAgentId(eventId))
    setDetailOpen(true)
  }, [])

  const handleCloseDetail = useCallback(() => {
    setChatOpen(false)
    setDetailOpen(false)
    setTimeout(() => {
      setSelectedAgentId(null)
      setSelectedEventId(null)
    }, 300)
  }, [])

  const handleDeleteAgent = useCallback(async () => {
    if (!selectedAgentId) return
    await window.api.deleteAgent(selectedAgentId)
    setChatOpen(false)
    setDetailOpen(false)
    setTimeout(() => {
      setSelectedAgentId(null)
      setSelectedEventId(null)
    }, 300)
  }, [selectedAgentId])

  // The detail card kicked off (or found) a running task — bring its
  // conversation forward. For just-created tasks the broadcast may not have
  // landed yet, so the card hands us the fresh agent to merge optimistically.
  const handleOpenChatForAgent = useCallback((agentId: string, agent?: MonitoringAgent) => {
    if (agent) {
      setAgents((prev) => (prev.some((a) => a.id === agent.id) ? prev : [...prev, agent]))
    }
    setSelectedAgentId(agentId)
    setCreateOpen(false)
    setDetailOpen(true)
    setChatOpen(true)
  }, [])

  // Back: return to the task card. Dismiss: drop the whole stack.
  const handleChatBack = useCallback(() => setChatOpen(false), [])
  const handleChatDismiss = useCallback(() => {
    handleCloseDetail()
  }, [handleCloseDetail])

  const handleRunNow = useCallback(async (eventId: string) => {
    const agentId = extractAgentId(eventId)
    const scheduledFor = extractScheduledFor(eventId)
    await window.api.runAgentNow(agentId, scheduledFor ?? undefined)
  }, [])

  const handleSkip = useCallback(async (eventId: string) => {
    const agentId = extractAgentId(eventId)
    const scheduledFor = extractScheduledFor(eventId)
    if (scheduledFor !== null) {
      await window.api.skipAgent(agentId, scheduledFor)
    }
  }, [])

  const handleReport = useCallback((eventId: string) => {
    const agentId = extractAgentId(eventId)
    const scheduledFor = extractScheduledFor(eventId)
    if (scheduledFor == null) return
    setReportAgentId(agentId)
    setReportScheduledFor(scheduledFor)
    setReportOpen(true)
  }, [])

  const handleCloseReport = useCallback(() => {
    setReportOpen(false)
    setTimeout(() => {
      setReportAgentId(null)
      setReportScheduledFor(null)
    }, 300)
  }, [])

  const reportAgent = useMemo(
    () => (reportAgentId ? agents.find((a) => a.id === reportAgentId) || null : null),
    [agents, reportAgentId]
  )

  const handleEscape = useCallback(() => {
    if (computerOpen) setComputerOpen(false)
    else if (settingsOpen) setSettingsOpen(false)
    else if (chatOpen) handleChatBack()
    else if (reportOpen) handleCloseReport()
    else if (detailOpen) handleCloseDetail()
    else if (createOpen) handleCloseCreate()
  }, [
    computerOpen,
    settingsOpen,
    chatOpen,
    reportOpen,
    detailOpen,
    createOpen,
    handleChatBack,
    handleCloseReport,
    handleCloseDetail,
    handleCloseCreate
  ])

  useKeyboard(
    useMemo(
      () => [
        { key: 'Escape', handler: handleEscape, ignoreInputs: false },
        { key: ',', meta: true, handler: handleToggleSettings, ignoreInputs: false },
        { key: 'n', meta: true, handler: handleAddAgent, ignoreInputs: false }
      ],
      [handleEscape, handleToggleSettings, handleAddAgent]
    )
  )

  return (
    <div className="app-container">
      <div className="app-body">
        <div className="drag-top-sidebar" />
        <TimelineSidebar
          agents={agents}
          selectedEventId={selectedEventId}
          onSelectEvent={handleSidebarSelect}
          onTakeControl={() => setComputerOpen(true)}
        />

        <GlassDiv
          className="app-action-btn app-action-btn--left"
          role="button"
          tabIndex={0}
          onClick={() => setSettingsOpen(true)}
        >
          <span className="app-action-btn-icon">
            <SettingsIcon size={18} color="currentColor" />
          </span>
        </GlassDiv>

        <GlassDiv
          className="app-action-btn app-action-btn--right"
          role="button"
          tabIndex={0}
          onClick={handleAddAgent}
        >
          <span className="app-action-btn-icon">
            <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path
                d="M7 1.5V12.5M1.5 7H12.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </GlassDiv>

        <div className="main-content">
          <EventFeed
            agents={agents}
            selectedEventId={selectedEventId}
            scrollTrigger={scrollTrigger}
            onRunNow={handleRunNow}
            onSkip={handleSkip}
            onSelectEvent={handleFeedSelect}
            onModify={handleFeedSelect}
            onReport={handleReport}
            onCreateTask={handleAddAgent}
          />
        </div>

        <AnimatePresence>
          {detailOpen && selectedAgent && (
            <motion.div
              className="detail-overlay"
              onClick={handleCloseDetail}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <motion.div
                className="detail-card"
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, y: -30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -30 }}
                transition={{ duration: 0.35, ease: [0.34, 1.2, 0.64, 1] }}
              >
                <AgentDetailView
                  agent={selectedAgent}
                  selectedEventId={selectedEventId}
                  onDelete={handleDeleteAgent}
                  onClose={handleCloseDetail}
                  onOpenChat={handleOpenChatForAgent}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {chatOpen && selectedAgent && (
            <motion.div
              className="detail-overlay"
              onClick={handleChatBack}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <motion.div
                className="detail-card detail-card--chat"
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, y: -30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -30 }}
                transition={{ duration: 0.35, ease: [0.34, 1.2, 0.64, 1] }}
              >
                <ChatDetailView
                  key={selectedAgent.id}
                  agent={selectedAgent}
                  onBack={handleChatBack}
                  onDismiss={handleChatDismiss}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {createOpen && (
            <motion.div
              className="detail-overlay"
              onClick={handleCloseCreate}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <motion.div
                className="detail-card"
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, y: -30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -30 }}
                transition={{ duration: 0.35, ease: [0.34, 1.2, 0.64, 1] }}
              >
                <AgentDetailView
                  agent={null}
                  onClose={handleCloseCreate}
                  onOpenChat={handleOpenChatForAgent}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {reportOpen && reportAgent && reportScheduledFor != null && (
            <motion.div
              className="detail-overlay"
              onClick={handleCloseReport}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <motion.div
                className="detail-card"
                onClick={(e) => e.stopPropagation()}
                initial={{ opacity: 0, y: -30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -30 }}
                transition={{ duration: 0.35, ease: [0.34, 1.2, 0.64, 1] }}
              >
                <RunReportView
                  agent={reportAgent}
                  initialScheduledFor={reportScheduledFor}
                  onClose={handleCloseReport}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {computerOpen && <ComputerUseOverlay onClose={() => setComputerOpen(false)} />}
        </AnimatePresence>

        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              className="settings-overlay"
              onClick={() => setSettingsOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Settings onClose={() => setSettingsOpen(false)} agentCount={agents.length} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

export default App
