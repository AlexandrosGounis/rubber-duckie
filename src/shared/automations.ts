import type { IntegrationId } from './integrations'

/**
 * Autopilot: rules that watch a connected planner and automatically queue a
 * one-shot Claude task for every new item assigned to you. The engine lives
 * in the main process (src/main/automations/engine.ts); these shapes and the
 * pure timing helper are shared with the renderer and tests.
 */

export type AutomationTiming = 'immediately' | 'next-morning'

export interface AutomationRule {
  id: string
  /** Which connected provider to watch. */
  provider: IntegrationId
  /**
   * Only react to items whose project/board/repo name contains this,
   * case-insensitive. Empty string = everything assigned to you.
   */
  projectFilter: string
  /** Working directory (the repo) for the spawned Claude runs. */
  cwd: string
  /** Standing instructions appended to every spawned run. */
  instructions: string
  /** Workflow step ids from WORKFLOW_STEPS (branch, pr, …). */
  workflowStepIds: string[]
  timing: AutomationTiming
  enabled: boolean
  createdAt: number
  /** Item keys (`provider:id`) already seen — bounded, newest last. */
  seenIds: string[]
  /**
   * False until the first successful poll. The first poll only records the
   * current backlog as seen — otherwise enabling a rule would instantly
   * spawn a run for every open item you already have.
   */
  baselined: boolean
  lastCheckedAt: number | null
  /** How many tasks this rule has auto-created. */
  spawnedCount: number
}

export const MORNING_HOUR = 9

/** Unix-ms run time for a rule's spawned task. `now` injectable for tests. */
export function computeAutomationRunTime(timing: AutomationTiming, now: Date = new Date()): number {
  if (timing === 'immediately') return now.getTime()
  const target = new Date(now)
  target.setHours(MORNING_HOUR, 0, 0, 0)
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1)
  return target.getTime()
}
