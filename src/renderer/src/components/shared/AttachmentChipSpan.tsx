import { useState } from 'react'
import './prompt-editor.css'

interface AttachmentChipSpanProps {
  path: string
  name?: string
  /** Object URL for a fresh drop — falls back to the local-file protocol. */
  thumb?: string | null
  isImage: boolean
  selected?: boolean
}

/**
 * The visual for one inline attachment chip — thumbnail (or paperclip) +
 * basename. Shared between the prompt editor's node view and the read-only
 * rendering inside sent chat bubbles.
 */
export function AttachmentChipSpan({
  path,
  name,
  thumb,
  isImage,
  selected
}: AttachmentChipSpanProps): React.JSX.Element {
  const [imgOk, setImgOk] = useState(true)
  const displayName = name || path.split('/').pop() || 'file'
  const src = thumb ?? (isImage ? `local-file://${path}` : null)
  return (
    <span className={`prompt-image-chip${selected ? ' selected' : ''}`} title={path}>
      {src && imgOk ? (
        <img
          className="prompt-image-chip-thumb"
          src={src}
          alt=""
          draggable={false}
          onError={() => setImgOk(false)}
        />
      ) : (
        <span className="prompt-image-chip-icon" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
            <path
              d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
      <span className="prompt-image-chip-name">{displayName}</span>
    </span>
  )
}
