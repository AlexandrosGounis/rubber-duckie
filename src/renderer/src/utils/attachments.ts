/**
 * The serialized form of an attachment inside prompt text — what Claude
 * actually receives. Round-trips: prompts containing markers re-render as
 * chips in the editor and in sent user bubbles.
 */
export const ATTACHMENT_MARKER_RE = /\[Attached (image|file): ([^\]]+)\]/g

export interface ResolvedAttachment {
  /** Absolute path Claude can Read. */
  path: string
  /** Display name — just the basename. */
  name: string
  /** Object URL for an image thumbnail — null when we have no bytes. */
  thumb: string | null
  isImage: boolean
}

/**
 * Turn a dropped/pasted File into something the prompt can reference,
 * mirroring Claude Code's terminal behavior (a file becomes its path and
 * Claude Reads it). Files dragged from Finder carry a real path; pasted
 * screenshots don't and get persisted to disk by the main process.
 */
export async function resolveAttachment(file: File): Promise<ResolvedAttachment | null> {
  const isImage = file.type.startsWith('image/')
  let path = window.api.getPathForFile(file)
  if (!path) {
    // No filesystem path (pasted or dragged from a web page) — only images
    // are worth persisting.
    if (!isImage) return null
    const saved = await window.api.saveAttachment({
      data: await file.arrayBuffer(),
      name: file.name || 'pasted.png'
    })
    if (!saved.success || !saved.path) return null
    path = saved.path
  }
  const thumb = isImage ? URL.createObjectURL(file) : null
  const name = file.name || path.split('/').pop() || 'file'
  return { path, name, thumb, isImage }
}
