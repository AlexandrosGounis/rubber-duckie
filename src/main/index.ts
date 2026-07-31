import { electronApp, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, net, protocol } from 'electron'
import { config } from 'dotenv'
import { readConfig, updateConfig } from './config'
import { createMainWindow } from './app/windows'
import { createTray, setupAppMenu } from './app/tray'
import { startRuntime, stopRuntime } from './app/runtime'
import { registerIpc } from './ipc'
import { openOnboarding } from './onboarding/window'
import { getPermissionsStatus } from './onboarding/permissions'
import { checkClaudeStatus } from './claude/status'
import { showBuddy } from './computer/overlay'
import { stopComputerUse, ensureCursorShown } from './computer/loop'

config({ path: ['.dev.vars', '.env'], quiet: true })

// Chromium elastic overscroll for nested scroll containers on macOS.
app.commandLine.appendSwitch('enable-features', 'ElasticOverscroll')

protocol.registerSchemesAsPrivileged([
  { scheme: 'local-file', privileges: { standard: false, supportFetchAPI: true, stream: true } }
])

// Fast path: permissions granted + onboarding done → duckie immediately, then
// a background Claude check that reopens onboarding if the CLI broke (signed
// out, uninstalled). Otherwise the checks run silently first: a machine that
// already passes everything (permissions + CLI + auth) never sees the
// onboarding window — it goes straight to the duck.
async function startup(): Promise<void> {
  const perms = getPermissionsStatus()
  if (perms.accessibility && (readConfig().onboardingComplete ?? false)) {
    void showBuddy()
    const status = await checkClaudeStatus()
    if (!status.ready) openOnboarding()
    return
  }
  if (perms.accessibility) {
    const status = await checkClaudeStatus()
    if (status.ready) {
      updateConfig({ onboardingComplete: true })
      void showBuddy()
      return
    }
  }
  openOnboarding()
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.rubberduckie')

  protocol.handle('local-file', (request) => {
    const filePath = decodeURIComponent(new URL(request.url).pathname)
    return net.fetch(`file://${filePath}`)
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createMainWindow()
  createTray()
  setupAppMenu()
  startRuntime()
  registerIpc()
  void startup()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    void showBuddy()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  stopRuntime()
  stopComputerUse()
  ensureCursorShown()
})
