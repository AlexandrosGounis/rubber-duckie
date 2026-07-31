import { ATTACHMENT_MARKER_RE } from '../../utils/attachments'
import { AttachmentChipSpan } from './AttachmentChipSpan'

/**
 * Read-only rendering of prompt text: attachment markers become the same
 * inline chips the editor shows, so a sent message looks exactly like it
 * did while being written.
 */
export function PromptText({ text }: { text: string }): React.JSX.Element {
  const parts: React.ReactNode[] = []
  const re = new RegExp(ATTACHMENT_MARKER_RE.source, 'g')
  let last = 0
  let key = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={key++}>{text.slice(last, m.index)}</span>)
    parts.push(<AttachmentChipSpan key={key++} path={m[2]} isImage={m[1] === 'image'} />)
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(<span key={key++}>{text.slice(last)}</span>)
  return <>{parts}</>
}
