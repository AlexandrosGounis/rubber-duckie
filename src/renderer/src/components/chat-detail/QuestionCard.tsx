import { useState } from 'react'
import type { ChatQuestion } from '../../../../shared/stream-log'

// Claude Code asked a question (AskUserQuestion). Headless runs can't show
// the CLI's picker, so the same options render here — clicking one sends
// the answer back into the session.
export function QuestionCard({
  questions,
  interactive,
  onAnswer
}: {
  questions: ChatQuestion[]
  interactive: boolean
  onAnswer: (text: string) => void
}): React.JSX.Element {
  const [selections, setSelections] = useState<Record<number, string[]>>({})

  // The common case — one single-choice question — answers in one click.
  const instant = questions.length === 1 && !questions[0].multiSelect

  const toggle = (qi: number, label: string): void => {
    if (!interactive) return
    if (instant) {
      onAnswer(label)
      return
    }
    const multi = questions[qi].multiSelect === true
    setSelections((prev) => {
      const current = prev[qi] ?? []
      const next = multi
        ? current.includes(label)
          ? current.filter((l) => l !== label)
          : [...current, label]
        : [label]
      return { ...prev, [qi]: next }
    })
  }

  const complete = questions.every((_, i) => (selections[i] ?? []).length > 0)

  const submit = (): void => {
    const lines = questions.map(
      (q, i) => `${q.header || q.question}: ${(selections[i] ?? []).join(', ')}`
    )
    onAnswer(lines.join('\n'))
  }

  return (
    <div className="chat-question">
      {questions.map((q, qi) => (
        <div key={qi} className="chat-question-block">
          {q.header && <span className="chat-question-header">{q.header}</span>}
          <p className="chat-question-text">{q.question}</p>
          <div className="chat-question-options">
            {q.options.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={`chat-question-option${
                  (selections[qi] ?? []).includes(opt.label) ? ' selected' : ''
                }`}
                onClick={() => toggle(qi, opt.label)}
                disabled={!interactive}
              >
                <span className="chat-question-option-label">{opt.label}</span>
                {opt.description && (
                  <span className="chat-question-option-desc">{opt.description}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}
      {!instant && interactive && (
        <button type="button" className="chat-question-send" onClick={submit} disabled={!complete}>
          Send answer →
        </button>
      )}
    </div>
  )
}
