// Shared types for the "computer use" experiment: Claude drives the real
// mouse/keyboard in a perceive→decide→act loop. The main process streams
// ComputerEvents to the renderer so the overlay log can render live.

// Conversations are open-ended: no hard step budget ends a run. Instead the
// host CHECKS IN with the user every N unattended steps ("keep going?"), so
// long tasks flow freely while the human stays in control. Any user contact
// (answering, steering, taking the mouse, ESC-pausing) resets the counter.
export const COMPUTER_CHECKIN_STEPS = 20

// Absolute runaway backstop only — check-ins gate real run length.
export const COMPUTER_MAX_ITERATIONS = 1000

/** The action vocabulary Claude "calls" by returning one of these per turn. */
export type ComputerActionName =
  | 'move_mouse'
  | 'click'
  | 'right_click'
  | 'double_click'
  | 'type_text'
  | 'press_key'
  | 'scroll'
  | 'activate_app'
  | 'wait'
  | 'ask_user'
  | 'done'
  | 'fail'

/** Max model-initiated ask_user pauses per run — guards against a question
 *  loop. Host check-ins don't count. */
export const COMPUTER_MAX_QUESTIONS = 25

export interface ComputerAction {
  thought?: string
  action: ComputerActionName | string
  // Loosely typed — validated/normalized in the main process.
  x?: number
  y?: number
  cx?: number
  cy?: number
  text?: string
  key?: string
  modifiers?: string[]
  dx?: number
  dy?: number
  name?: string
  ms?: number
  summary?: string
  reason?: string
  button?: string
  question?: string
  options?: string[]
}

export type ComputerFinishReason =
  | 'done'
  | 'failed'
  | 'max-iterations'
  | 'error'
  | 'aborted'
  | 'no-permission'

export type ComputerEvent =
  | { type: 'started'; task: string; maxIterations: number }
  | { type: 'iteration'; n: number; app: string; elementCount: number }
  // Full-fidelity diagnostics line (timings, raw replies, nudges) — mirrored
  // to a log file on disk and to a copyable box in the renderer.
  | { type: 'trace'; line: string }
  | { type: 'thinking'; n: number }
  | { type: 'action'; n: number; thought?: string; action: string; detail: string }
  | { type: 'executed'; n: number; ok: boolean; result: string }
  | { type: 'ask'; n: number; question: string; options?: string[] }
  | { type: 'answer'; n: number; answer: string }
  | { type: 'done'; summary: string }
  | { type: 'failed'; reason: string }
  | { type: 'finished'; reason: ComputerFinishReason; steps: number }
  | { type: 'error'; message: string }
