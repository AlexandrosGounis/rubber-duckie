const TOOL_ICON: Record<string, string> = {
  Bash: '▶',
  Edit: '✎',
  MultiEdit: '✎',
  Write: '✎',
  NotebookEdit: '✎',
  Read: '⊙',
  Glob: '⌕',
  Grep: '⌕',
  WebSearch: '⌕',
  WebFetch: '⊙',
  Task: '⎇',
  TodoWrite: '☰'
}

export function describeTool(name: string, input: Record<string, unknown>): string {
  const icon = TOOL_ICON[name] ?? '·'
  switch (name) {
    case 'Bash':
      return `${icon} ${truncate(String(input.command ?? ''), 80)}`
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'Read':
    case 'NotebookEdit':
      return `${icon} ${name} ${shortPath(String(input.file_path ?? input.notebook_path ?? ''))}`
    case 'Glob':
    case 'Grep':
      return `${icon} ${name} ${truncate(String(input.pattern ?? ''), 60)}`
    case 'WebSearch':
      return `${icon} search ${truncate(String(input.query ?? ''), 60)}`
    case 'WebFetch':
      return `${icon} fetch ${truncate(String(input.url ?? ''), 60)}`
    default:
      return `${icon} ${name}`
  }
}

function shortPath(p: string): string {
  if (!p) return ''
  const parts = p.split('/')
  return parts.length <= 3 ? p : '…/' + parts.slice(-2).join('/')
}

function truncate(s: string, n: number): string {
  const oneLine = s.replace(/\s+/g, ' ').trim()
  return oneLine.length > n ? oneLine.slice(0, n - 1) + '…' : oneLine
}
