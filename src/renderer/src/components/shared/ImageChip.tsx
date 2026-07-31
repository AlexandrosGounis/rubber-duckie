import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Node, mergeAttributes } from '@tiptap/core'
import { AttachmentChipSpan } from './AttachmentChipSpan'

/** Inline atom node: an attachment chip that behaves like a single character. */
export const ImageChip = Node.create({
  name: 'imageChip',
  inline: true,
  group: 'inline',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      path: { default: '' },
      name: { default: '' },
      thumb: { default: null },
      isImage: { default: true }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-prompt-chip]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ 'data-prompt-chip': '' }, HTMLAttributes),
      String(node.attrs.name ?? '')
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageChipView)
  }
})

function ImageChipView({ node, selected }: NodeViewProps): React.JSX.Element {
  const { path, name, thumb, isImage } = node.attrs as {
    path: string
    name: string
    thumb: string | null
    isImage: boolean
  }
  return (
    <NodeViewWrapper as="span" className="prompt-chip-nodeview" contentEditable={false}>
      <AttachmentChipSpan
        path={path}
        name={name}
        thumb={thumb}
        isImage={isImage}
        selected={selected}
      />
    </NodeViewWrapper>
  )
}
