import type { Editor, JSONContent } from '@tiptap/react'
import type { EditorView } from '@tiptap/pm/view'
import { resolveAttachment, ATTACHMENT_MARKER_RE } from '../../utils/attachments'

export async function insertFileChips(view: EditorView, files: File[], pos: number): Promise<void> {
  let insertPos = pos
  for (const file of files) {
    const resolved = await resolveAttachment(file)
    if (!resolved) continue
    const chipType = view.state.schema.nodes.imageChip
    if (!chipType) return
    const node = chipType.create({
      path: resolved.path,
      name: resolved.name,
      thumb: resolved.thumb,
      isImage: resolved.isImage
    })
    const clamped = Math.min(insertPos, view.state.doc.content.size)
    view.dispatch(view.state.tr.insert(clamped, node))
    insertPos = clamped + node.nodeSize
  }
}

/** Plain text (with attachment markers) → doc with imageChip nodes. */
export function docFromText(text: string): JSONContent {
  const paragraphs: JSONContent[] = text.split('\n').map((line) => {
    const content: JSONContent[] = []
    const re = new RegExp(ATTACHMENT_MARKER_RE.source, 'g')
    let last = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) content.push({ type: 'text', text: line.slice(last, m.index) })
      const path = m[2]
      content.push({
        type: 'imageChip',
        attrs: {
          path,
          name: path.split('/').pop() || path,
          thumb: null,
          isImage: m[1] === 'image'
        }
      })
      last = m.index + m[0].length
    }
    if (last < line.length) content.push({ type: 'text', text: line.slice(last) })
    return content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' }
  })
  return { type: 'doc', content: paragraphs }
}

/** Doc → plain text, chips serialized back to attachment markers. */
export function textFromEditor(editor: Editor): string {
  const lines: string[] = []
  editor.state.doc.forEach((block) => {
    let line = ''
    block.descendants((node) => {
      if (node.isText) line += node.text ?? ''
      else if (node.type.name === 'imageChip') {
        line += `[Attached ${node.attrs.isImage ? 'image' : 'file'}: ${node.attrs.path}]`
      } else if (node.type.name === 'hardBreak') line += '\n'
      return true
    })
    lines.push(line)
  })
  return lines.join('\n')
}
