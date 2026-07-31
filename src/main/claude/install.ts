import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import type { ClaudeInstallEvent } from '../../shared/claude'
import { resolveClaudeBin, spawnEnv } from './bin'
import { fakeClaudeMode, setFakeInstalled } from './status'

export const CLAUDE_INSTALL_COMMAND = 'curl -fsSL https://claude.ai/install.sh | bash'
export const CLAUDE_INSTALL_URL = 'https://claude.com/claude-code'

type Emit = (event: ClaudeInstallEvent) => void

let child: ChildProcessWithoutNullStreams | null = null
let fakeTimers: ReturnType<typeof setTimeout>[] = []
let finished = false

export function startClaudeInstall(emit: Emit): { started: boolean } {
  cancelClaudeInstall()
  finished = false

  if (fakeClaudeMode() === 'missing') {
    const lines = ['Downloading Claude Code…', 'Verifying checksum…', 'Installing to ~/.local/bin…']
    lines.forEach((line, i) =>
      fakeTimers.push(setTimeout(() => emit({ type: 'log', line }), 700 * (i + 1)))
    )
    fakeTimers.push(
      setTimeout(() => {
        setFakeInstalled(true)
        emit({ type: 'done', ok: true, path: '~/.local/bin/claude (simulated)', error: null })
      }, 3200)
    )
    return { started: true }
  }

  child = spawn('/bin/bash', ['-c', CLAUDE_INSTALL_COMMAND], {
    env: spawnEnv(),
    windowsHide: true
  })

  let buffer = ''
  const onData = (chunk: Buffer): void => {
    buffer += chunk.toString()
    let idx: number
    while ((idx = buffer.search(/[\r\n]/)) !== -1) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (line) emit({ type: 'log', line })
    }
  }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)

  child.on('error', (err) => {
    if (finished) return
    finished = true
    child = null
    emit({ type: 'done', ok: false, path: null, error: err.message })
  })

  child.on('exit', (code) => {
    if (finished) return
    finished = true
    child = null
    const path = resolveClaudeBin()
    if (code === 0 && path) {
      emit({ type: 'done', ok: true, path, error: null })
    } else {
      emit({
        type: 'done',
        ok: false,
        path,
        error:
          code === 0
            ? 'Installer finished but the claude binary was not found'
            : `Installer exited with code ${code}`
      })
    }
  })

  return { started: true }
}

export function cancelClaudeInstall(): { success: boolean } {
  finished = true
  for (const t of fakeTimers) clearTimeout(t)
  fakeTimers = []
  if (child) {
    try {
      child.kill()
    } catch {
      // Already gone.
    }
    child = null
  }
  return { success: true }
}
