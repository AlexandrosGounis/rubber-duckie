import { ESCALATE_CLEAN_TURNS } from './constants'
import { stickyStatus } from './status'
import { trace } from './trace'
import type { Driver, Emit, RunCtx } from './types'

export function createRunCtx(init: {
  task: string
  files: string[]
  emit: Emit
  t0: number
  primaryModel: string
  escalateModel: string
  primary: Driver
}): RunCtx {
  const ctx: RunCtx = {
    ...init,
    userMemory: '',
    senior: null,
    lastDriver: init.primary,
    // Long tool digs land in the trace; the HUD's quips rotate on their own.
    onActivity: (label) => trace(`turn ${ctx.turn} tool: ${label}`),
    stepLog: [],
    seniorTurnsLeft: 0,
    seniorTurnsTotal: 0,
    steps: 0,
    turn: 0,
    questions: 0,
    askMsTotal: 0,
    lastResult: '',
    finish: 'max-iterations',
    finishText: '',
    parseNudges: 0,
    confNudges: 0,
    failNudges: 0,
    doneNudges: 0,
    lastSig: '',
    sigRepeats: 0,
    failStreak: 0,
    uiDirty: false,
    lastFp: '',
    escalate: (reason) => {
      if (init.primaryModel === init.escalateModel) return // nothing stronger to call in
      if (ctx.seniorTurnsLeft === 0) {
        trace(`escalate → ${init.escalateModel}: ${reason}`)
        stickyStatus('Calling in the big duck…')
      } else {
        trace(`escalation re-armed: ${reason}`)
      }
      ctx.seniorTurnsLeft = ESCALATE_CLEAN_TURNS
    }
  }
  return ctx
}
