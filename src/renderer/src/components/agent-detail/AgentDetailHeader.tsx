import { useRef, useCallback, useEffect } from 'react'
import type { MonitoringAgent } from '../../../../shared/agent-types'
import { EventIcon } from '../shared/EventIcon'

interface AgentDetailHeaderProps {
  /** Null while creating a brand-new task. */
  agent: MonitoringAgent | null
  titleText: string
  onTitleChange: (text: string) => void
}

export function AgentDetailHeader({
  agent,
  titleText,
  onTitleChange
}: AgentDetailHeaderProps): React.JSX.Element {
  const ref = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el === document.activeElement) return
    if (el.textContent !== titleText) el.textContent = titleText
  }, [titleText])

  // A fresh task starts with the title focused, ready to type.
  useEffect(() => {
    if (!agent) ref.current?.focus()
  }, [agent])

  const sync = useCallback(() => {
    const text = ref.current?.textContent?.trim() || ''
    onTitleChange(text || agent?.title || '')
  }, [agent?.title, onTitleChange])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        ref.current?.blur()
      }
      if (e.key === 'Escape') {
        if (ref.current) ref.current.textContent = agent?.title ?? ''
        ref.current?.blur()
      }
    },
    [agent?.title]
  )

  return (
    <div className="detail-header">
      <EventIcon size={48} />
      <h2
        ref={ref}
        className="detail-agent-title"
        data-placeholder="Task Title"
        contentEditable
        suppressContentEditableWarning
        onInput={sync}
        onBlur={sync}
        onKeyDown={handleKeyDown}
      />
    </div>
  )
}
