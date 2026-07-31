import { spawn } from 'child_process'
import { existsSync } from 'fs'

/**
 * Pre-flight prompt enhancement: a quick, cheap `claude -p` call (haiku)
 * that rewrites the user's raw task into a sharper brief before the real
 * run starts — goal, constraints, definition of done, and (when the task
 * decomposes) an instruction to fan out parallel subagents.
 *
 * Strictly best-effort: any failure (claude missing, timeout, empty or
 * suspicious output) resolves to null and the caller runs the raw prompt
 * unchanged. The enhancement must never be able to break a scheduled run.
 */

const ENHANCE_TIMEOUT_MS = 75_000
/** Outputs wildly longer than this are likely a confused transcript, not a brief. */
const MAX_ENHANCED_CHARS = 4_000

const META_PROMPT_PREFIX = `You are the planning pass for an autonomous coding agent. Rewrite the task below into a precise execution brief for that agent. The brief must:
- State the goal in one line, then concrete requirements and constraints.
- Define what "done" means (tests pass, builds clean, behavior verified).
- Call out likely edge cases or pitfalls worth checking.
- If the task splits into independent parts, instruct the agent to fan out parallel subagents (its Task tool) and then integrate the results.
- Preserve the user's intent exactly — sharpen it, never expand the scope.
- Stay under 250 words. Do not use any tools.

Output ONLY the rewritten brief, with no preamble and no commentary — your entire reply is fed verbatim to the coding agent.

The task:
`

export function enhancePrompt(rawPrompt: string, cwd: string): Promise<string | null> {
  return new Promise((resolve) => {
    const workdir = cwd && existsSync(cwd) ? cwd : process.env.HOME || process.cwd()

    let child: ReturnType<typeof spawn>
    try {
      child = spawn(
        'claude',
        ['-p', META_PROMPT_PREFIX + rawPrompt, '--output-format', 'json', '--model', 'haiku'],
        { cwd: workdir, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
      )
    } catch {
      resolve(null)
      return
    }

    let out = ''
    let settled = false
    const settle = (value: string | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // already gone
      }
      settle(null)
    }, ENHANCE_TIMEOUT_MS)

    child.stdout?.on('data', (chunk) => {
      out += String(chunk)
    })
    child.on('error', () => settle(null))
    child.on('exit', (code) => {
      if (code !== 0) {
        settle(null)
        return
      }
      try {
        const parsed = JSON.parse(out)
        const text = typeof parsed.result === 'string' ? parsed.result.trim() : ''
        if (!text || parsed.is_error || text.length > MAX_ENHANCED_CHARS) {
          settle(null)
          return
        }
        settle(text)
      } catch {
        settle(null)
      }
    })
  })
}
