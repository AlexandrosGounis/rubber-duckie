import { useCallback, useEffect, useRef } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import { ChatDetailHeader } from './ChatDetailHeader'
import { ChatInputBar } from './ChatInputBar'
import { ChatTurnBlock } from './ChatTurnBlock'
import { useSessionChat } from './useSessionChat'
import './chat-detail.css'

interface ChatDetailViewProps {
  agent: MonitoringAgent
  /** Return to the agent detail card. */
  onBack: () => void
  /** Close the chat AND the agent detail underneath it. */
  onDismiss: () => void
}

// The task's conversation with Claude: every run is a turn. The input at the
// bottom resumes the task's session, so it works like one continuous chat.
export function ChatDetailView({
  agent,
  onBack,
  onDismiss
}: ChatDetailViewProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const { turns, sessionId, loaded, running, sending, sendError, sendMessage, followups } =
    useSessionChat(agent, stickToBottom)

  // Keep pinned to the newest message unless the user scrolled up.
  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [turns])

  return (
    <div className="chat-detail">
      <ChatDetailHeader
        agentId={agent.id}
        title={agent.title}
        sessionId={sessionId}
        onBack={onBack}
        onDismiss={onDismiss}
      />

      <div className="chat-detail-scroll" ref={scrollRef} onScroll={handleScroll}>
        <div className="chat-detail-messages">
          {turns.length === 0 && (
            <div className="chat-detail-empty">
              {loaded ? 'No conversation yet — Claude is warming up…' : 'Loading conversation…'}
            </div>
          )}
          {turns.map((turn, i) => (
            <ChatTurnBlock
              key={turn.scheduledFor}
              turn={turn}
              // Question options stay clickable only on the latest finished
              // turn — earlier questions were already answered downstream.
              interactive={i === turns.length - 1 && !running && !sending}
              onAnswer={sendMessage}
            />
          ))}
        </div>
      </div>

      <ChatInputBar
        followups={followups}
        sendError={sendError}
        running={running}
        sending={sending}
        onSend={sendMessage}
      />
    </div>
  )
}
