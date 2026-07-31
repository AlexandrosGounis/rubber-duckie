import { useState } from 'react'

// Collapsed by default; expands to show the raw prompt next to what the
// pre-flight enhancement pass actually ran.
export function EnhancedPromptDisclosure({
  rawPrompt,
  enhancedPrompt
}: {
  rawPrompt: string
  enhancedPrompt: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className={`report-enhanced ${open ? 'open' : ''}`}>
      <button type="button" className="report-enhanced-toggle" onClick={() => setOpen((o) => !o)}>
        <span className="report-enhanced-spark">✨</span>
        Claude expanded your prompt into a full brief
        <span className="report-enhanced-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="report-enhanced-body">
          <div className="report-enhanced-col">
            <span className="report-enhanced-col-label">You wrote</span>
            <p className="report-enhanced-text report-enhanced-raw">{rawPrompt}</p>
          </div>
          <div className="report-enhanced-col">
            <span className="report-enhanced-col-label">Claude ran</span>
            <p className="report-enhanced-text">{enhancedPrompt}</p>
          </div>
        </div>
      )}
    </div>
  )
}
