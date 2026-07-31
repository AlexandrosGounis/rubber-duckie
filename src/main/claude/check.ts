import { execFile } from 'child_process'
import { promisify } from 'util'
import { claudeBin, resolveClaudeBin, spawnEnv } from './bin'

const execFileAsync = promisify(execFile)

export interface ClaudeCliStatus {
  installed: boolean
  version: string | null
  path: string | null
  error: string | null
}

const CHECK_TIMEOUT_MS = 5000

export async function checkClaudeCli(): Promise<ClaudeCliStatus> {
  const path = resolveClaudeBin()
  try {
    const { stdout } = await execFileAsync(claudeBin(), ['--version'], {
      timeout: CHECK_TIMEOUT_MS,
      windowsHide: true,
      env: spawnEnv()
    })
    return { installed: true, version: stdout.trim() || null, path, error: null }
  } catch (err) {
    return {
      installed: false,
      version: null,
      path,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}
