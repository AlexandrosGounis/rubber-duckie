import { app, dialog, ipcMain, shell } from 'electron'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { readConfig, updateConfig } from '../config'
import { dirInfo } from '../dir-info'
import { getMainWindow } from '../app/windows'

export function registerMiscIpc(): void {
  ipcMain.handle('get-config', () => {
    const cfg = readConfig()
    return {
      onboardingComplete: cfg.onboardingComplete ?? false,
      defaultCwd: cfg.defaultCwd ?? process.env.HOME ?? '',
      homeDir: process.env.HOME ?? ''
    }
  })

  ipcMain.handle('set-onboarding-complete', () => {
    updateConfig({ onboardingComplete: true })
    return { success: true }
  })

  ipcMain.handle('set-default-cwd', (_event, cwd: string) => {
    updateConfig({ defaultCwd: cwd })
    return { success: true }
  })

  ipcMain.handle('pick-folder', async () => {
    const win = getMainWindow()
    if (!win) return { canceled: true, path: null }
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, path: null }
    }
    return { canceled: false, path: result.filePaths[0] }
  })

  ipcMain.handle('open-url', async (_event, url: string) => {
    void shell.openExternal(url)
    return { success: true }
  })

  ipcMain.handle('dir-info', (_event, params: { path: string }) => dirInfo(params.path))

  // Pasted/web images have no filesystem path — persist the bytes so the
  // prompt can reference a real file Claude can Read.
  ipcMain.handle('save-attachment', (_event, params: { data: ArrayBuffer; name: string }) => {
    try {
      const dir = join(app.getPath('userData'), 'attachments')
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
      const rawExt = params.name.includes('.') ? params.name.split('.').pop()! : 'png'
      const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
      const path = join(dir, `${randomUUID()}.${ext}`)
      writeFileSync(path, Buffer.from(params.data))
      return { success: true, path }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'save failed' }
    }
  })
}
