import type { ClaudeSession } from './session'
import type { Emit } from './types'

// Cross-module mutable state for the single active run (one run at a time).
export const run = {
  aborted: false,
  running: false,
  activeSessions: [] as ClaudeSession[],
  activeEmit: null as Emit | null,
  // Resolver for an in-flight ask_user pause; null when no question is open.
  pendingAnswer: null as ((answer: string | null) => void) | null,
  // Unsolicited HUD messages, drained into the next prompt as instructions.
  steerQueue: [] as string[],
  // Frontmost app from the last snapshot — steering hands focus back to it.
  lastFrontApp: '',
  chatPaused: false,
  // Steps since the user last touched the run — drives check-ins.
  stepsSinceUser: 0,
  // Takeover-watcher state (both the watcher and the loop mutate these).
  expectedMouse: null as { x: number; y: number } | null,
  lastUserInputAt: 0,
  // True while synthetic input is in flight — its cursor moves aren't the user's.
  executingAction: false,
  // Suspended during ask_user pauses (the user is SUPPOSED to move).
  watcherSuspended: false,
  userTookOver: false,
  userPausedNow: false
}
