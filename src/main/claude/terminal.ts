import { spawn } from 'child_process'
import { existsSync } from 'fs'

/**
 * Open the task's Claude session in a real terminal: launches Terminal.app
 * cd'd into the task's working directory running `claude --resume <id>`,
 * which drops the user into the exact conversation the app has been
 * driving — full interactive Claude Code, same context.
 *
 * macOS only (osascript); other platforms get a graceful error.
 */
export function openSessionInTerminal(opts: { cwd: string; sessionId: string }): {
  success: boolean
  error?: string
} {
  if (process.platform !== 'darwin') {
    return { success: false, error: 'Opening a terminal session is only supported on macOS' }
  }
  if (!/^[0-9a-f-]{36}$/i.test(opts.sessionId)) {
    return { success: false, error: 'Invalid session id' }
  }

  const cwd = opts.cwd && existsSync(opts.cwd) ? opts.cwd : process.env.HOME || '/'
  // Single-quote the path for the shell; the session id is validated above.
  const shellCmd = `cd '${cwd.replace(/'/g, `'\\''`)}' && claude --resume ${opts.sessionId}`
  // Escape for the AppleScript string literal.
  const appleCmd = shellCmd.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

  try {
    spawn(
      'osascript',
      [
        '-e',
        'tell application "Terminal" to activate',
        '-e',
        `tell application "Terminal" to do script "${appleCmd}"`
      ],
      { detached: true, stdio: 'ignore' }
    ).unref()
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to open terminal' }
  }
}
