import { ipcMain } from 'electron'
import {
  listIntegrations,
  connectIntegration,
  disconnectIntegration,
  fetchIntegrationTasks
} from '../integrations'
import type { IntegrationId } from '../../shared/integrations'
import { automations } from '../app/runtime'
import type { NewAutomationInput } from '../automations/engine'
import { broadcast } from '../app/windows'

export function registerIntegrationIpc(): void {
  ipcMain.handle('integrations-list', () => listIntegrations())

  ipcMain.handle(
    'integration-connect',
    async (_event, id: IntegrationId, params?: Record<string, string>) => {
      try {
        const info = await connectIntegration(id, params, {
          // GitHub device flow surfaces a short code typed into
          // github.com/login/device — relayed to the renderer mid-flight.
          onDeviceCode: (code) => broadcast('integration-device-code', { id, ...code })
        })
        broadcast('integrations-updated', listIntegrations())
        return { success: true, integration: info }
      } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Connect failed' }
      }
    }
  )

  ipcMain.handle('integration-disconnect', (_event, id: IntegrationId) => {
    try {
      const info = disconnectIntegration(id)
      broadcast('integrations-updated', listIntegrations())
      return { success: true, integration: info }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Disconnect failed' }
    }
  })

  ipcMain.handle('integration-tasks', async (_event, id?: IntegrationId) => {
    try {
      const tasks = await fetchIntegrationTasks(id)
      return { success: true, tasks }
    } catch (err) {
      return {
        success: false,
        tasks: [],
        error: err instanceof Error ? err.message : 'Task fetch failed'
      }
    }
  })

  ipcMain.handle('automations-list', () => automations().list())

  ipcMain.handle('automation-create', (_event, input: NewAutomationInput) => {
    const rule = automations().create(input)
    return { success: true, rule }
  })

  ipcMain.handle(
    'automation-update',
    (_event, id: string, patch: Partial<NewAutomationInput> & { enabled?: boolean }) => {
      automations().update(id, patch)
      return { success: true }
    }
  )

  ipcMain.handle('automation-delete', (_event, id: string) => {
    automations().remove(id)
    return { success: true }
  })
}
