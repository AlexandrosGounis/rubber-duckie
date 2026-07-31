// IDLE timeout, not a turn cap — re-armed on every byte the CLI streams.
export const CALL_TIMEOUT_MS = 120_000
export const SETTLE_MS = 200
// At 500ms an activation can lose the race against the capture.
export const ACTIVATE_SETTLE_MS = 700
// Head starts only — captureReady() does the real waiting.
export const NAV_SETTLE_MS = 150
export const TYPE_SETTLE_MS = 150
// HARD budget from "action executed" to "asking the model" (settle + this).
export const CAPTURE_DEADLINE_MS = 3000
// Chromium/WebKit build AX trees lazily — a half-loaded snapshot provokes a
// full "still loading → wait" model round-trip (benchmarked 2026-07).
export const CAPTURE_DEADLINE_BROWSER_MS = 6000
// After a mutating batch: how long to wait for the tree to CHANGE from its
// pre-action fingerprint before concluding the batch was a no-op.
export const CHANGE_WAIT_MS = 1200
export const CHANGE_WAIT_BROWSER_MS = 3500
export const CAPTURE_POLL_MS = 250
// Clamp on the model's explicit wait action — the host already auto-waits.
export const MAX_WAIT_MS = 2500
// Below this self-reported confidence the host refuses to execute and pushes
// the model to ask_user instead of guessing; capped so it can't stall.
export const CONFIDENCE_MIN = 0.6
export const MAX_CONFIDENCE_NUDGES = 2
// Corrective re-asks for an unparseable reply before the run is declared dead.
export const MAX_PARSE_NUDGES = 3
// Five lets a whole form flow land in ONE model round-trip — at ~10s/turn,
// avoided turns are the single biggest speed lever.
export const MAX_BATCH = 5
export const BATCH_GAP_MS = 120
// Focus-moving actions get the longer gap so the OS delivers focus first.
export const BATCH_FOCUS_GAP_MS = 300
// Two-tier driving, all through the CLI (stays on the subscription): Haiku
// takes routine turns; Opus is pulled in on struggle signals (see escalate).
// DUCKIE_COMPUTER_MODEL / DUCKIE_COMPUTER_ESCALATE_MODEL override either seat.
export const DEFAULT_MODEL = 'haiku'
export const ESCALATE_MODEL = 'opus'
// Benchmarked 2026-07: ~10s/turn warm vs ~13s at high; low measured the same
// as medium, so medium keeps the quality margin.
export const DEFAULT_EFFORT = 'medium'
// Senior seat keeps the wheel until this many clean turns land in a row.
export const ESCALATE_CLEAN_TURNS = 2
// A primary-seat turn slower than this reads as "struggling".
export const SLOW_TURN_MS = 75_000
