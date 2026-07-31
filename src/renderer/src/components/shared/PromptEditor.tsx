import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { ImageChip } from './ImageChip'
import { insertFileChips, docFromText, textFromEditor } from './prompt-doc'
import './prompt-editor.css'

export interface PromptEditorHandle {
  /** The prompt as plain text, chips serialized to attachment markers. */
  getText: () => string
  clear: () => void
  focus: () => void
}

interface PromptEditorProps {
  initialText?: string
  placeholder?: string
  disabled?: boolean
  /** Enter submits (Shift+Enter inserts a newline) — chat-input behavior. */
  submitOnEnter?: boolean
  onSubmit?: () => void
  onEmptyChange?: (empty: boolean) => void
  className?: string
}

/** Tiptap prompt input. Dropped/pasted images become inline chips at the
 * cursor/drop position that behave like a single character. */
export const PromptEditor = forwardRef<PromptEditorHandle, PromptEditorProps>(function PromptEditor(
  {
    initialText = '',
    placeholder = '',
    disabled = false,
    submitOnEnter = false,
    onSubmit,
    onEmptyChange,
    className
  },
  ref
): React.JSX.Element {
  // editorProps closures are created once — route them through refs so
  // they always see the latest callbacks.
  const submitRef = useRef(onSubmit)
  submitRef.current = onSubmit
  const emptyRef = useRef(onEmptyChange)
  emptyRef.current = onEmptyChange
  const submitOnEnterRef = useRef(submitOnEnter)
  submitOnEnterRef.current = submitOnEnter

  const editor = useEditor({
    extensions: [
      // Plain-text editing only — no formatting, no markdown shortcuts.
      StarterKit.configure({
        heading: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        code: false,
        codeBlock: false,
        bold: false,
        italic: false,
        strike: false,
        horizontalRule: false
      }),
      Placeholder.configure({ placeholder }),
      ImageChip
    ],
    content: docFromText(initialText),
    editable: !disabled,
    onUpdate: ({ editor: e }) => emptyRef.current?.(textFromEditor(e).trim().length === 0),
    editorProps: {
      handleKeyDown: (_view, event) => {
        if (submitOnEnterRef.current && event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          submitRef.current?.()
          return true
        }
        return false
      },
      handleDrop: (view, event) => {
        const files = event.dataTransfer?.files
        if (!files?.length) return false
        event.preventDefault()
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
        void insertFileChips(view, Array.from(files), coords?.pos ?? view.state.selection.to)
        return true
      },
      handlePaste: (view, event) => {
        const files = event.clipboardData?.files
        if (!files?.length) return false
        event.preventDefault()
        void insertFileChips(view, Array.from(files), view.state.selection.to)
        return true
      }
    }
  })

  useEffect(() => {
    editor?.setEditable(!disabled)
  }, [editor, disabled])

  useImperativeHandle(
    ref,
    () => ({
      getText: () => (editor ? textFromEditor(editor) : ''),
      clear: () => editor?.commands.clearContent(true),
      focus: () => editor?.commands.focus('end')
    }),
    [editor]
  )

  return (
    <EditorContent
      editor={editor}
      className={`prompt-editor${disabled ? ' prompt-editor--disabled' : ''}${
        className ? ` ${className}` : ''
      }`}
    />
  )
})
