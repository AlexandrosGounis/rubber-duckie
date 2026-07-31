import { DEFAULT_MODEL } from './constants'
import { SYSTEM_PROMPT } from './prompt'
import { ClaudeSession } from './session'
import { run } from './state'
import { trace } from './trace'
import type { Driver } from './types'

// Spawning the CLI and ingesting the (large, stable) system prompt is the
// slowest part of turn 1 (~11s cold vs ~4.5s warm, benchmarked 2026-07).
// The buddy pings us when its task input gains focus, so the boot happens
// while the user is still typing.
let prewarm: { session: ClaudeSession; model: string; ready: Promise<string | null> } | null = null
let prewarmTtl: NodeJS.Timeout | null = null

function dropPrewarm(): void {
  if (prewarmTtl) clearTimeout(prewarmTtl)
  prewarmTtl = null
  prewarm?.session.kill()
  prewarm = null
}

export function prewarmComputerUse(): void {
  if (run.running || prewarm) return
  const model = process.env.DUCKIE_COMPUTER_MODEL || DEFAULT_MODEL
  const session = new ClaudeSession(model)
  const ready = session.ask(
    `${SYSTEM_PROMPT}\n\nThat is your standing briefing. The GOAL and first SNAPSHOT arrive in the next message. Reply exactly: READY`
  )
  prewarm = { session, model, ready }
  // An unused warm session must not linger as a zombie process forever.
  prewarmTtl = setTimeout(dropPrewarm, 10 * 60_000)
}

// Adopt the pre-warmed session if one is ready — its CLI is booted and the
// system prompt ingested (briefed). A failed priming turn means the session
// may have respawned WITHOUT that history: fall back to cold.
export async function adoptPrewarm(primaryModel: string): Promise<Driver | null> {
  if (prewarm && prewarm.model === primaryModel) {
    const p = prewarm
    if (prewarmTtl) clearTimeout(prewarmTtl)
    prewarmTtl = null
    prewarm = null
    const ack = await p.ready
    if (ack != null) {
      trace('pre-warmed session adopted')
      return { session: p.session, model: p.model, briefed: true, tasked: false, seen: 0 }
    }
    p.session.kill()
    trace('pre-warmed session was dead → cold start')
    return null
  }
  if (prewarm) dropPrewarm()
  return null
}
