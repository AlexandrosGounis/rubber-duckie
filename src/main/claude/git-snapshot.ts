import { execFile } from 'child_process'
import { promisify } from 'util'
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { dirname } from 'path'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT_MS = 8000

/**
 * Resolve the current HEAD SHA in `cwd`. Returns null if cwd isn't a git
 * repo, git isn't installed, or anything else goes wrong — capturing a
 * diff is a nice-to-have, not load-bearing.
 */
export async function captureHeadSha(cwd: string): Promise<string | null> {
  if (!cwd || !existsSync(cwd)) return null
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      windowsHide: true
    })
    const sha = stdout.trim()
    return sha.length > 0 ? sha : null
  } catch {
    return null
  }
}

/**
 * Compute `git diff <startSha>` (compares startSha to the current working
 * tree, so it picks up both committed and uncommitted work) plus the
 * `--stat` summary. Writes results to `${basePath}.diff` and
 * `${basePath}.diff-stat` next to the run's log file.
 *
 * Best-effort: silently no-ops on any failure.
 */
export async function captureDiffSidecars(opts: {
  cwd: string
  startSha: string
  basePath: string
}): Promise<void> {
  const { cwd, startSha, basePath } = opts
  if (!cwd || !existsSync(cwd)) return

  const dir = dirname(basePath)
  if (!existsSync(dir)) {
    try {
      mkdirSync(dir, { recursive: true })
    } catch {
      return
    }
  }

  await Promise.all([
    runGitToFile(cwd, ['diff', '--stat', startSha], `${basePath}.diff-stat`),
    runGitToFile(cwd, ['diff', startSha], `${basePath}.diff`)
  ])
}

async function runGitToFile(cwd: string, args: string[], outPath: string): Promise<void> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true
    })
    writeFileSync(outPath, stdout, 'utf-8')
  } catch {
    // best-effort
  }
}
