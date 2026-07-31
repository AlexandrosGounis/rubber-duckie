import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import type { ClaudeLoginEvent } from '../../shared/claude'
import { claudeBin, spawnEnv } from './bin'
import { checkClaudeStatus, fakeClaudeMode, setFakeLoggedIn } from './status'

type Emit = (event: ClaudeLoginEvent) => void

let child: ChildProcessWithoutNullStreams | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let fakeTimers: ReturnType<typeof setTimeout>[] = []
let emitter: Emit | null = null
let finished = false

// First https URL in the raw output. The CLI wraps it in an OSC-8 hyperlink,
// so the match is terminated cleanly by the ESC/BEL of the escape sequence.
// eslint-disable-next-line no-control-regex
const URL_RE = /https:\/\/[^\s\u0007\u001b]+/

/**
 * Run `claude auth login` on the user's behalf. It works without a TTY:
 * the CLI opens the browser itself, prints the OAuth URL, and reads the
 * pasted confirmation code from stdin. We forward its progress as events
 * and additionally poll the (token-free) auth status so the flow also
 * completes when the browser hand-off finishes without a pasted code.
 */
export function startClaudeLogin(emit: Emit): { started: boolean } {
  cancelClaudeLogin()
  emitter = emit
  finished = false

  if (fakeClaudeMode() === 'logged-out') {
    fakeTimers.push(setTimeout(() => emit({ type: 'url', url: 'https://claude.com/login' }), 400))
    fakeTimers.push(setTimeout(() => emit({ type: 'awaiting-code' }), 1200))
    return { started: true }
  }

  let buffer = ''
  let urlSent = false
  let codePromptSent = false

  child = spawn(claudeBin(), ['auth', 'login'], { windowsHide: true, env: spawnEnv() })

  const onData = (chunk: Buffer): void => {
    buffer += chunk.toString()
    if (!urlSent) {
      const match = buffer.match(URL_RE)
      if (match) {
        urlSent = true
        emit({ type: 'url', url: match[0] })
      }
    }
    if (!codePromptSent && /paste code/i.test(buffer)) {
      codePromptSent = true
      emit({ type: 'awaiting-code' })
    }
  }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)

  child.on('error', (err) => {
    if (finished) return
    finished = true
    cleanup()
    child = null
    emit({ type: 'error', message: err.message })
  })

  child.on('exit', (code) => {
    if (finished) return
    finished = true
    cleanup()
    child = null
    // Exit usually means the login completed (or was abandoned) — confirm
    // against the credentials rather than trusting the exit code.
    void checkClaudeStatus().then((status) => {
      if (status.ready) emit({ type: 'success' })
      else emit({ type: 'closed', code })
    })
  })

  pollTimer = setInterval(() => {
    void checkClaudeStatus().then((status) => {
      if (!status.ready || finished) return
      finished = true
      cleanup()
      killChild()
      emit({ type: 'success' })
    })
  }, 3000)

  return { started: true }
}

export function submitClaudeLoginCode(code: string): { success: boolean } {
  const trimmed = code.trim()
  if (!trimmed) return { success: false }

  if (fakeClaudeMode() === 'logged-out') {
    fakeTimers.push(
      setTimeout(() => {
        setFakeLoggedIn(true)
        emitter?.({ type: 'success' })
      }, 900)
    )
    return { success: true }
  }

  if (!child || !child.stdin.writable) return { success: false }
  child.stdin.write(trimmed + '\n')
  return { success: true }
}

export function cancelClaudeLogin(): { success: boolean } {
  finished = true
  cleanup()
  killChild()
  return { success: true }
}

function cleanup(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  for (const timer of fakeTimers) clearTimeout(timer)
  fakeTimers = []
}

function killChild(): void {
  if (!child) return
  try {
    child.kill()
  } catch {
    // Already gone.
  }
  child = null
}
