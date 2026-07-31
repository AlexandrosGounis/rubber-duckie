import type { ComputerEvent, ComputerFinishReason } from '../../shared/computer'
import type { ClaudeSession } from './session'

export type Emit = (event: ComputerEvent) => void

// A seat at the wheel: its own persistent CLI session (own history), so it
// needs briefing (system prompt), tasking (goal + files + memory), and a
// catch-up on steps the OTHER seat executed — `seen` indexes the step log.
export interface Driver {
  session: ClaudeSession
  model: string
  briefed: boolean
  tasked: boolean
  seen: number
}

// Per-run mutable state shared by the loop phases.
export interface RunCtx {
  task: string
  files: string[]
  emit: Emit
  userMemory: string
  t0: number
  primaryModel: string
  escalateModel: string
  primary: Driver
  senior: Driver | null
  // Seat with the freshest full picture — gets the end-of-run memory update.
  lastDriver: Driver
  onActivity: (label: string) => void
  stepLog: string[]
  // > 0 → senior seat has the wheel; clean senior turns decrement it.
  seniorTurnsLeft: number
  seniorTurnsTotal: number
  steps: number
  turn: number
  questions: number
  askMsTotal: number
  lastResult: string
  finish: ComputerFinishReason
  finishText: string
  parseNudges: number
  confNudges: number
  failNudges: number
  doneNudges: number
  // Signature of the previous executed action + consecutive repeat count.
  lastSig: string
  sigRepeats: number
  failStreak: number
  // Previous turn mutated the UI → next capture polls for tree stability,
  // first waiting for the tree to move off this pre-action fingerprint.
  uiDirty: boolean
  lastFp: string
  escalate: (reason: string) => void
}
