import { app, Notification } from 'electron'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { AgentScheduler } from '../agents/scheduler'
import { loadAgents, saveAgents } from '../agents/persistence'
import { AutomationEngine } from '../automations/engine'
import { loadAutomations, saveAutomations } from '../automations/persistence'
import { fetchIntegrationTasks } from '../integrations'
import { ensureDir } from '../dir-info'
import { AgentStatus } from '../../shared/enums'
import type { MonitoringAgent, AgentExecutionLog } from '../../shared/agent-types'
import { broadcast } from './windows'

let agentScheduler: AgentScheduler
let automationEngine: AutomationEngine

export const scheduler = (): AgentScheduler => agentScheduler
export const automations = (): AutomationEngine => automationEngine

export function startRuntime(): void {
  agentScheduler = new AgentScheduler(
    (agents) => {
      saveAgents(agents)
      broadcast('agents-updated', agents)
    },
    {
      runsDir: join(app.getPath('userData'), 'task-runs'),
      onRunFinished: (agent, log) => notifyRunFinished(agent, log)
    }
  )
  try {
    const persisted = loadAgents()
    if (persisted.length > 0) agentScheduler.loadAgents(persisted)
  } catch {
    // Ignore load errors on startup.
  }

  automationEngine = new AutomationEngine({
    fetchTasks: (id) => fetchIntegrationTasks(id),
    spawnTask: ({ title, prompt, cwd, scheduledTime, task }) => {
      createTaskAgent({ title, prompt, cwd, scheduledTime, scheduleDays: [], oneShot: true })
      try {
        new Notification({
          title: `Autopilot queued: ${title}`,
          body: `New ${task.kind} from ${task.provider}${task.project ? ` · ${task.project}` : ''}`
        }).show()
      } catch {
        // Notifications are best-effort.
      }
    },
    onChange: (rules) => {
      saveAutomations(rules)
      broadcast('automations-updated', rules)
    }
  })
  try {
    automationEngine.load(loadAutomations())
  } catch {
    // Ignore load errors on startup.
  }
  automationEngine.start()
}

export function stopRuntime(): void {
  agentScheduler?.stopAll()
  automationEngine?.stop()
}

export function createTaskAgent(params: {
  title: string
  prompt: string
  cwd: string
  scheduledTime: number
  scheduleDays: number[]
  oneShot: boolean
  model?: string | null
  effort?: string | null
}): MonitoringAgent {
  const cwd = params.cwd || process.env.HOME || ''
  ensureDir(cwd)
  const agent: MonitoringAgent = {
    id: randomUUID(),
    title: params.title || 'Untitled Task',
    prompt: params.prompt,
    cwd,
    model: params.model ?? null,
    effort: params.effort ?? null,
    status: AgentStatus.Active,
    intervalMs: 86_400_000,
    createdAt: Date.now(),
    lastRunAt: null,
    executionLog: [],
    errorCount: 0,
    maxConsecutiveErrors: 5,
    scheduledTime: params.scheduledTime,
    startTimestamp: params.scheduledTime,
    finalTimestamp: null,
    skippedOccurrences: [],
    scheduleDays: params.scheduleDays,
    oneShot: params.oneShot
  }
  agentScheduler.addAgent(agent)
  return agent
}

function notifyRunFinished(agent: MonitoringAgent, log: AgentExecutionLog): void {
  try {
    const ok = !log.error && (log.exitCode === 0 || (log.exitCode == null && log.error == null))
    const title = ok ? `${agent.title} — done` : `${agent.title} — failed`
    let body: string
    if (log.error) body = log.error.slice(0, 200)
    else if (log.exitCode === 0) body = 'Run completed successfully.'
    else if (log.exitCode != null) body = `claude exited with code ${log.exitCode}.`
    else body = 'Run finished.'
    new Notification({ title, body }).show()
  } catch {
    // Notifications are best-effort.
  }
}
