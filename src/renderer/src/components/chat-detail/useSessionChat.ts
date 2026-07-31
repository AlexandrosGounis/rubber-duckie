import { useState, useCallback, useEffect, useMemo } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import type { ChatSegment } from '../../../../shared/stream-log'
import { parseRunReport } from '../../../../shared/run-report'

export interface ChatTurn {
  scheduledFor: number
  startedAt: number
  prompt: string
  segments: ChatSegment[]
  running: boolean
  isError: boolean
  error?: string
}

const POLL_MS = 700

interface SessionChat {
  turns: ChatTurn[]
  sessionId: string | null
  loaded: boolean
  running: boolean
  sending: boolean
  sendError: string | null
  sendMessage: (text: string) => Promise<boolean>
  followups: string[]
}

export function useSessionChat(
  agent: MonitoringAgent,
  stickToBottom: { current: boolean }
): SessionChat {
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [sessionId, setSessionId] = useState<string | null>(agent.sessionId ?? null)
  const [loaded, setLoaded] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  // The broadcast-updated agent prop is the freshest signal for "in flight".
  const running = useMemo(
    () => agent.executionLog.some((l) => l.finishedAt == null && !l.error),
    [agent.executionLog]
  )

  const fetchChat = useCallback(async () => {
    const result = await window.api.readSessionChat({ agentId: agent.id })
    if (!result.exists) return
    setTurns(result.turns)
    setSessionId(result.sessionId)
    setLoaded(true)
  }, [agent.id])

  // Fetch on mount and whenever a run starts/finishes; poll while in flight.
  useEffect(() => {
    fetchChat()
    if (!running) return
    const id = setInterval(fetchChat, POLL_MS)
    return () => clearInterval(id)
  }, [fetchChat, running, agent.executionLog.length])

  const sendMessage = useCallback(
    async (text: string): Promise<boolean> => {
      const msg = text.trim()
      if (!msg || running || sending) return false
      setSending(true)
      setSendError(null)
      try {
        const result = await window.api.sendChatMessage({ agentId: agent.id, prompt: msg })
        if (result.success) {
          stickToBottom.current = true
          fetchChat()
          return true
        }
        setSendError(result.error ?? 'Message failed to send')
        return false
      } finally {
        setSending(false)
      }
    },
    [running, sending, agent.id, fetchChat]
  )

  // The latest finished turn's nous-report block is hidden from the
  // transcript, but its suggestions become one-click follow-ups.
  const followups = useMemo(() => {
    if (running || turns.length === 0) return []
    const lastTurn = turns[turns.length - 1]
    if (lastTurn.running) return []
    const texts = lastTurn.segments.filter((s) => s.kind === 'text')
    const lastText = texts.length > 0 ? texts[texts.length - 1].text : ''
    const report = lastText ? parseRunReport(lastText) : null
    if (!report) return []
    const list = [...report.followups]
    if (report.next && !list.includes(report.next)) list.push(report.next)
    return list.slice(0, 3)
  }, [turns, running])

  return { turns, sessionId, loaded, running, sending, sendError, sendMessage, followups }
}
