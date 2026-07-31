import { execFile } from 'child_process'
import { promisify } from 'util'
import { app } from 'electron'
import { checkClaudeCli } from './check'
import { claudeBin, spawnEnv } from './bin'
import type { ClaudeAuthInfo, ClaudePingResult, ClaudeStatus } from '../../shared/claude'

const execFileAsync = promisify(execFile)

const AUTH_TIMEOUT_MS = 10_000
const PING_TIMEOUT_MS = 90_000

// DUCKIE_FAKE_CLAUDE=missing|logged-out simulates CLI states so the whole
// onboarding flow (install → sign in → test) can be exercised end-to-end
// without touching a real install.
export type FakeClaudeMode = 'missing' | 'logged-out' | null

export function fakeClaudeMode(): FakeClaudeMode {
  const v = process.env.DUCKIE_FAKE_CLAUDE
  return v === 'missing' || v === 'logged-out' ? v : null
}

let fakeLoggedIn = false
let fakeInstalled = false

export function setFakeLoggedIn(value: boolean): void {
  fakeLoggedIn = value
}

export function setFakeInstalled(value: boolean): void {
  fakeInstalled = value
}

export async function checkClaudeStatus(): Promise<ClaudeStatus> {
  const fake = fakeClaudeMode()
  if (fake === 'missing' && !fakeInstalled) {
    return {
      installed: false,
      version: null,
      path: null,
      error: 'Simulated: DUCKIE_FAKE_CLAUDE=missing',
      auth: null,
      ready: false
    }
  }
  if (fake) {
    const auth: ClaudeAuthInfo = fakeLoggedIn
      ? {
          loggedIn: true,
          authMethod: 'claude.ai',
          email: 'you@example.com',
          subscriptionType: 'max'
        }
      : { loggedIn: false, authMethod: null, email: null, subscriptionType: null }
    return {
      installed: true,
      version: `simulated (DUCKIE_FAKE_CLAUDE=${fake})`,
      path: '/usr/local/bin/claude',
      error: null,
      auth,
      ready: fakeLoggedIn
    }
  }

  const cli = await checkClaudeCli()
  if (!cli.installed) return { ...cli, auth: null, ready: false }
  const auth = await checkClaudeAuth()
  return { ...cli, auth, ready: auth?.loggedIn === true }
}

async function checkClaudeAuth(): Promise<ClaudeAuthInfo | null> {
  let stdout = ''
  try {
    const res = await execFileAsync(claudeBin(), ['auth', 'status', '--json'], {
      timeout: AUTH_TIMEOUT_MS,
      windowsHide: true,
      env: spawnEnv()
    })
    stdout = res.stdout
  } catch (err) {
    // A signed-out CLI exits non-zero but still prints the JSON we need.
    stdout = (err as { stdout?: string })?.stdout ?? ''
  }
  try {
    const parsed = JSON.parse(stdout)
    return {
      loggedIn: parsed.loggedIn === true,
      authMethod: typeof parsed.authMethod === 'string' ? parsed.authMethod : null,
      email: typeof parsed.email === 'string' ? parsed.email : null,
      subscriptionType: typeof parsed.subscriptionType === 'string' ? parsed.subscriptionType : null
    }
  } catch {
    return null
  }
}

// Cheapest model, no session persistence, run from userData so no project
// CLAUDE.md joins the context; exercises --dangerously-skip-permissions — the
// same flag every unattended run uses, so a passing ping proves the pipeline.
export async function pingClaude(): Promise<ClaudePingResult> {
  if (fakeClaudeMode()) {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    return { ok: true, reply: 'pong (simulated)', durationMs: 1200, costUsd: 0, error: null }
  }

  const started = Date.now()
  try {
    const { stdout } = await execFileAsync(
      claudeBin(),
      [
        '-p',
        'Reply with exactly: pong',
        '--model',
        'haiku',
        '--output-format',
        'json',
        '--dangerously-skip-permissions',
        '--no-session-persistence'
      ],
      {
        timeout: PING_TIMEOUT_MS,
        windowsHide: true,
        cwd: app.getPath('userData'),
        env: spawnEnv()
      }
    )
    const parsed = JSON.parse(stdout)
    const durationMs =
      typeof parsed.duration_ms === 'number' ? parsed.duration_ms : Date.now() - started
    const costUsd = typeof parsed.total_cost_usd === 'number' ? parsed.total_cost_usd : null
    if (parsed.is_error) {
      return {
        ok: false,
        reply: null,
        durationMs,
        costUsd,
        error: typeof parsed.result === 'string' ? parsed.result : 'Claude returned an error'
      }
    }
    return {
      ok: true,
      reply: typeof parsed.result === 'string' ? parsed.result.trim() : 'ok',
      durationMs,
      costUsd,
      error: null
    }
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string }
    const detail = (e.stderr || e.stdout || e.message || 'claude failed to run').trim()
    return {
      ok: false,
      reply: null,
      durationMs: Date.now() - started,
      costUsd: null,
      error: detail.slice(0, 400)
    }
  }
}

export async function logoutClaude(): Promise<{ success: boolean; error: string | null }> {
  if (fakeClaudeMode()) {
    setFakeLoggedIn(false)
    return { success: true, error: null }
  }
  try {
    await execFileAsync(claudeBin(), ['auth', 'logout'], {
      timeout: AUTH_TIMEOUT_MS,
      windowsHide: true,
      env: spawnEnv()
    })
    return { success: true, error: null }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}
