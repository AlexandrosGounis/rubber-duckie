// Resumes the actual Claude session with a follow-up prompt.
export function ContinuePanel({
  open,
  prompt,
  canContinue,
  onStart,
  onCancel,
  onPromptChange,
  onSubmit
}: {
  open: boolean
  prompt: string
  canContinue: boolean
  onStart: () => void
  onCancel: () => void
  onPromptChange: (value: string) => void
  onSubmit: () => void
}): React.JSX.Element {
  return (
    <div className="report-continue">
      {!open ? (
        <button
          type="button"
          className="report-cta-btn report-cta-primary report-continue-trigger"
          onClick={onStart}
          disabled={!canContinue}
          title={
            canContinue
              ? 'Resume this Claude session with a follow-up'
              : 'Continue is available once the run finishes'
          }
        >
          Continue working →
        </button>
      ) : (
        <div className="report-continue-box">
          <label className="report-continue-label">
            Continue this session — Claude keeps everything it already did
          </label>
          <textarea
            className="report-continue-input"
            value={prompt}
            autoFocus
            placeholder="What should the follow-up focus on?"
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSubmit()
            }}
          />
          <div className="report-continue-actions">
            <button type="button" className="report-cta-btn" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className="report-cta-btn report-cta-primary"
              onClick={onSubmit}
              disabled={!prompt.trim()}
            >
              Run follow-up →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
