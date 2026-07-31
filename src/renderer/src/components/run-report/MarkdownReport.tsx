import { useEffect, useMemo, useRef } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import './run-report.css'

interface MarkdownReportProps {
  /** Raw text content from the run log file. */
  content: string
}

// ANSI escape codes — `claude -p` can still emit color sequences in a
// subprocess context. Strip them before parsing as markdown or they'd show
// up as garbage characters in the rendered output.
// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1b\[[0-9;]*[a-zA-Z]/g

// Matches absolute paths we'd reasonably want to open from a report. We
// recognize macOS (/Users/...), Linux (/home/...), and common system roots.
// Stops at whitespace and common markdown/punctuation boundaries.
const ABSOLUTE_PATH_REGEX = /(?:\/Users|\/home|\/opt|\/var|\/tmp|\/etc)\/[^\s<>"'`()[\]{}|*]+/g

function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, '')
}

function renderHtml(content: string): string {
  const cleaned = stripAnsi(content)
  // marked.parse with default options returns a string. `breaks: true`
  // converts newlines to <br> for chat-like rendering; we want that since
  // Claude's output often has soft line breaks.
  marked.setOptions({ breaks: true, gfm: true })
  const raw = marked.parse(cleaned, { async: false }) as string
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onclick', 'onerror', 'onload', 'onmouseover']
  })
}

/**
 * Walk the rendered container after mount and wrap matched absolute paths in
 * clickable chips. We do this on the DOM rather than fighting the markdown
 * source so paths embedded inside lists, code spans (excluded), and prose
 * all behave consistently.
 */
function wrapPathChips(container: HTMLDivElement): void {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      // Skip inside <code>/<pre> so we don't munge code samples
      let p: Node | null = node.parentNode
      while (p) {
        if (p.nodeName === 'CODE' || p.nodeName === 'PRE') return NodeFilter.FILTER_REJECT
        p = p.parentNode
      }
      return NodeFilter.FILTER_ACCEPT
    }
  })
  const targets: Text[] = []
  let n: Node | null
  while ((n = walker.nextNode())) targets.push(n as Text)

  for (const node of targets) {
    const text = node.nodeValue || ''
    ABSOLUTE_PATH_REGEX.lastIndex = 0
    if (!ABSOLUTE_PATH_REGEX.test(text)) continue
    ABSOLUTE_PATH_REGEX.lastIndex = 0

    const frag = document.createDocumentFragment()
    let lastIdx = 0
    let match: RegExpExecArray | null
    while ((match = ABSOLUTE_PATH_REGEX.exec(text)) !== null) {
      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)))
      }
      const chip = document.createElement('button')
      chip.className = 'report-path-chip'
      chip.type = 'button'
      chip.setAttribute('data-path', match[0])
      chip.textContent = match[0]
      frag.appendChild(chip)
      lastIdx = match.index + match[0].length
    }
    if (lastIdx < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIdx)))
    }
    node.parentNode?.replaceChild(frag, node)
  }
}

export function MarkdownReport({ content }: MarkdownReportProps): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const html = useMemo(() => renderHtml(content), [content])

  useEffect(() => {
    if (ref.current) wrapPathChips(ref.current)
  }, [html])

  const handleClick = (e: React.MouseEvent): void => {
    const target = e.target as HTMLElement
    if (target.classList?.contains('report-path-chip')) {
      const path = target.getAttribute('data-path')
      if (path) window.api.openUrl(`file://${path}`)
      return
    }
    // External links: route through openUrl so they don't navigate the renderer
    if (target.tagName === 'A') {
      const href = (target as HTMLAnchorElement).getAttribute('href')
      if (href && /^https?:/.test(href)) {
        e.preventDefault()
        window.api.openUrl(href)
      } else if (href && href.startsWith('file://')) {
        e.preventDefault()
        window.api.openUrl(href)
      }
    }
  }

  return (
    <div
      ref={ref}
      className="markdown-report"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
