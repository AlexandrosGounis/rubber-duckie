import { randomUUID } from 'crypto'
import type { AutomationRule } from '../../shared/automations'
import { computeAutomationRunTime } from '../../shared/automations'
import type { ExternalTask, IntegrationId } from '../../shared/integrations'
import { composeTaskPrompt } from '../../shared/task-compose'

// Autopilot: polls providers and spawns a one-shot Claude task per NEW
// matching item. "New" is relative to the rule's baseline — the first
// successful poll only records the existing backlog, so enabling a rule
// never floods the schedule with stale items.

export interface SpawnedTaskParams {
  title: string
  prompt: string
  cwd: string
  scheduledTime: number
  rule: AutomationRule
  task: ExternalTask
}

export interface AutomationEngineOptions {
  fetchTasks: (id: IntegrationId) => Promise<ExternalTask[]>
  spawnTask: (params: SpawnedTaskParams) => void
  onChange: (rules: AutomationRule[]) => void
  /** Poll cadence; injectable for tests. */
  pollMs?: number
}

export type NewAutomationInput = Pick<
  AutomationRule,
  'provider' | 'projectFilter' | 'cwd' | 'instructions' | 'workflowStepIds' | 'timing'
>

const DEFAULT_POLL_MS = 5 * 60_000
/** Delay before the first poll after startup — let the app settle. */
const FIRST_TICK_DELAY_MS = 15_000
const MAX_SEEN_IDS = 500

function itemKey(task: ExternalTask): string {
  return `${task.provider}:${task.id}`
}

export class AutomationEngine {
  private rules = new Map<string, AutomationRule>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private ticking = false
  private readonly pollMs: number

  constructor(private opts: AutomationEngineOptions) {
    this.pollMs = opts.pollMs ?? DEFAULT_POLL_MS
  }

  load(rules: AutomationRule[]): void {
    for (const rule of rules) this.rules.set(rule.id, rule)
  }

  list(): AutomationRule[] {
    return Array.from(this.rules.values())
  }

  create(input: NewAutomationInput): AutomationRule {
    const rule: AutomationRule = {
      id: randomUUID(),
      ...input,
      enabled: true,
      createdAt: Date.now(),
      seenIds: [],
      baselined: false,
      lastCheckedAt: null,
      spawnedCount: 0
    }
    this.rules.set(rule.id, rule)
    this.notify()
    return rule
  }

  update(id: string, patch: Partial<NewAutomationInput> & { enabled?: boolean }): void {
    const rule = this.rules.get(id)
    if (!rule) return
    Object.assign(rule, patch)
    this.notify()
  }

  remove(id: string): void {
    if (this.rules.delete(id)) this.notify()
  }

  start(): void {
    this.stop()
    this.timer = setTimeout(() => this.loopTick(), FIRST_TICK_DELAY_MS)
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private loopTick(): void {
    void this.tick().finally(() => {
      this.timer = setTimeout(() => this.loopTick(), this.pollMs)
    })
  }

  /** One poll pass over every enabled rule. Public so tests can drive it. */
  async tick(): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      let changed = false
      for (const rule of this.rules.values()) {
        if (!rule.enabled) continue

        let tasks: ExternalTask[]
        try {
          tasks = await this.opts.fetchTasks(rule.provider)
        } catch {
          // Token expired or provider down — try again next tick.
          rule.lastCheckedAt = Date.now()
          changed = true
          continue
        }

        const filter = rule.projectFilter.trim().toLowerCase()
        const matching = filter
          ? tasks.filter((t) => (t.project ?? '').toLowerCase().includes(filter))
          : tasks
        rule.lastCheckedAt = Date.now()
        changed = true

        if (!rule.baselined) {
          rule.seenIds = matching.map(itemKey)
          rule.baselined = true
          continue
        }

        const seen = new Set(rule.seenIds)
        for (const task of matching) {
          if (seen.has(itemKey(task))) continue
          this.opts.spawnTask({
            title: task.key ? `${task.key} ${task.title}` : task.title,
            prompt: composeTaskPrompt({
              task,
              instructions: rule.instructions,
              stepIds: rule.workflowStepIds
            }),
            cwd: rule.cwd,
            scheduledTime: computeAutomationRunTime(rule.timing),
            rule,
            task
          })
          rule.seenIds.push(itemKey(task))
          rule.spawnedCount++
        }
        if (rule.seenIds.length > MAX_SEEN_IDS) {
          rule.seenIds = rule.seenIds.slice(-MAX_SEEN_IDS)
        }
      }
      if (changed) this.notify()
    } finally {
      this.ticking = false
    }
  }

  private notify(): void {
    this.opts.onChange(this.list())
  }
}
