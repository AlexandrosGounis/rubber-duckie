import { ChevronLeftIcon, TerminalIcon, XIcon } from '../../assets/icons/AppIcons'
import { GlassDiv } from '../ui/GlassDiv'

export function ChatDetailHeader({
  agentId,
  title,
  sessionId,
  onBack,
  onDismiss
}: {
  agentId: string
  title: string
  sessionId: string | null
  onBack: () => void
  onDismiss: () => void
}): React.JSX.Element {
  const handleOpenTerminal = (): void => {
    window.api.openSessionTerminal({ agentId })
  }

  return (
    <header className="chat-detail-header">
      <GlassDiv
        className="chat-detail-back"
        role="button"
        tabIndex={0}
        onClick={onBack}
        title="Back to task"
      >
        <ChevronLeftIcon size={18} />
      </GlassDiv>
      <div className="chat-detail-heading">
        <h2 className="chat-detail-title">{title}</h2>
        <span className="chat-detail-session">
          {sessionId ? `session ${sessionId.slice(0, 8)}` : 'no session yet'}
        </span>
      </div>
      <div className="chat-detail-header-actions">
        <button
          type="button"
          className="chat-detail-terminal-btn"
          onClick={handleOpenTerminal}
          disabled={!sessionId}
          title={
            sessionId
              ? 'Continue this exact conversation in your terminal (claude --resume)'
              : 'Run the task once to create the session'
          }
        >
          <TerminalIcon size={14} />
          <span>Open in Terminal</span>
        </button>
        <GlassDiv
          className="chat-detail-dismiss"
          role="button"
          tabIndex={0}
          onClick={onDismiss}
          title="Dismiss"
        >
          <XIcon size={18} />
        </GlassDiv>
      </div>
    </header>
  )
}
