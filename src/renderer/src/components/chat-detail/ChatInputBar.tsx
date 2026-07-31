import { useState, useCallback, useRef } from 'react'
import { SendIcon } from '../../assets/icons/AppIcons'
import { PromptEditor, type PromptEditorHandle } from '../shared/PromptEditor'

export function ChatInputBar({
  followups,
  sendError,
  running,
  sending,
  onSend
}: {
  followups: string[]
  sendError: string | null
  running: boolean
  sending: boolean
  onSend: (text: string) => Promise<boolean>
}): React.JSX.Element {
  const [draftEmpty, setDraftEmpty] = useState(true)
  const editorRef = useRef<PromptEditorHandle>(null)

  const handleSend = useCallback(async () => {
    const text = editorRef.current?.getText() ?? ''
    const ok = await onSend(text)
    if (ok) editorRef.current?.clear()
  }, [onSend])

  const canSend = !draftEmpty && !running && !sending

  return (
    <div className="chat-detail-input-bar">
      {followups.length > 0 && (
        <div className="chat-followups">
          {followups.map((f) => (
            <button
              key={f}
              type="button"
              className="chat-followup-pill"
              onClick={() => onSend(f)}
              disabled={sending}
              title={f}
            >
              <span className="chat-followup-arrow">↳</span>
              <span className="chat-followup-text">{f}</span>
            </button>
          ))}
        </div>
      )}
      {sendError && <div className="chat-detail-send-error">{sendError}</div>}
      <div className="chat-detail-input-row">
        <PromptEditor
          ref={editorRef}
          className="prompt-editor--chat"
          placeholder="Message Claude… (drop or paste images to attach)"
          disabled={running}
          submitOnEnter
          onSubmit={handleSend}
          onEmptyChange={setDraftEmpty}
        />
        <button
          type="button"
          className="chat-detail-send"
          onClick={handleSend}
          disabled={!canSend}
          title="Send (Enter)"
        >
          <SendIcon size={14} color="#1a1a1a" />
          <span>Send</span>
        </button>
      </div>
    </div>
  )
}
