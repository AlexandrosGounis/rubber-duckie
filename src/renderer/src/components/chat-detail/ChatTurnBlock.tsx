import { stripReportBlocks } from '../../../../shared/run-report'
import { MarkdownReport } from '../run-report/MarkdownReport'
import { PromptText } from '../shared/PromptText'
import { QuestionCard } from './QuestionCard'
import type { ChatTurn } from './useSessionChat'

export function ChatTurnBlock({
  turn,
  interactive,
  onAnswer
}: {
  turn: ChatTurn
  interactive: boolean
  onAnswer: (text: string) => void
}): React.JSX.Element {
  // While token deltas are streaming in, the growing text IS the activity
  // indicator — only show the dots when nothing is being typed yet.
  const last = turn.segments[turn.segments.length - 1]
  const isTyping = turn.running && !(last?.kind === 'text' && last.partial)
  return (
    <div className="chat-turn">
      <div className="chat-msg chat-msg-user">
        <div className="chat-bubble chat-bubble-user">
          <PromptText text={turn.prompt} />
        </div>
      </div>

      {(turn.segments.length > 0 || turn.running || turn.error) && (
        <div className="chat-msg chat-msg-assistant">
          <div className="chat-bubble chat-bubble-assistant">
            {turn.segments.map((seg, i) => {
              if (seg.kind === 'text') {
                // The trailing nous-report block stays in the log (it feeds
                // the report view and follow-up pills) but is hidden here.
                const visible = stripReportBlocks(seg.text)
                if (!visible) return null
                return <MarkdownReport key={i} content={visible} />
              }
              if (seg.kind === 'question') {
                return (
                  <QuestionCard
                    key={i}
                    questions={seg.questions}
                    interactive={interactive && !turn.running}
                    onAnswer={onAnswer}
                  />
                )
              }
              return (
                <div key={i} className="chat-tool-chip" title={seg.name}>
                  {seg.detail}
                </div>
              )
            })}
            {isTyping && (
              <div className="chat-typing" aria-label="Claude is working">
                <span />
                <span />
                <span />
              </div>
            )}
            {turn.error && <div className="chat-turn-error">{turn.error}</div>}
          </div>
        </div>
      )}
    </div>
  )
}
