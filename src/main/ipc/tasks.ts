import { ipcMain } from 'electron'
import { scheduler, createTaskAgent } from '../app/runtime'
import { ensureDir } from '../dir-info'
import type { MonitoringAgent } from '../../shared/agent-types'

export function registerTaskIpc(): void {
  ipcMain.handle('get-agents', () => scheduler().getAgents())

  ipcMain.handle('pause-agent', (_event, id: string) => {
    scheduler().pauseAgent(id)
    return { success: true }
  })

  ipcMain.handle('resume-agent', (_event, id: string) => {
    scheduler().resumeAgent(id)
    return { success: true }
  })

  ipcMain.handle('delete-agent', (_event, id: string) => {
    scheduler().deleteAgent(id)
    return { success: true }
  })

  ipcMain.handle('update-agent', (_event, id: string, patch: Record<string, unknown>) => {
    if (typeof patch.cwd === 'string' && patch.cwd) ensureDir(patch.cwd)
    scheduler().updateAgent(id, patch as Partial<MonitoringAgent>)
    return { success: true }
  })

  ipcMain.handle('run-agent-now', async (_event, id: string, scheduledFor?: number) => {
    try {
      await scheduler().runNow(id, scheduledFor)
      return { success: true }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Run failed' }
    }
  })

  ipcMain.handle('skip-agent', (_event, id: string, scheduledFor: number) => {
    scheduler().skip(id, scheduledFor)
    return { success: true }
  })

  ipcMain.handle(
    'continue-run',
    (_event, params: { agentId: string; scheduledFor: number; prompt: string }) => {
      scheduler().continueRun(params.agentId, params.scheduledFor, params.prompt)
      return { success: true }
    }
  )

  ipcMain.handle(
    'create-agent',
    (
      _event,
      params: {
        title: string
        prompt: string
        cwd: string
        scheduledTime: number
        scheduleDays: number[]
        oneShot: boolean
        model?: string | null
        effort?: string | null
      }
    ) => {
      const agent = createTaskAgent(params)
      // Full agent returned so the renderer can open its chat immediately.
      return { success: true, agentId: agent.id, agent }
    }
  )

  ipcMain.handle('delete-all-agents', () => {
    const agents = scheduler().getAgents()
    for (const a of agents) scheduler().deleteAgent(a.id)
    return { success: true, deleted: agents.length }
  })
}
