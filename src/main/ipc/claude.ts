import { ipcMain } from 'electron'
import { checkClaudeStatus, pingClaude, logoutClaude } from '../claude/status'
import { startClaudeLogin, submitClaudeLoginCode, cancelClaudeLogin } from '../claude/login'
import { startClaudeInstall, cancelClaudeInstall } from '../claude/install'
import { broadcast } from '../app/windows'

export function registerClaudeIpc(): void {
  ipcMain.handle('claude-status', async () => checkClaudeStatus())
  ipcMain.handle('claude-ping', async () => pingClaude())
  ipcMain.handle('claude-login-start', () =>
    startClaudeLogin((event) => broadcast('claude-login-event', event))
  )
  ipcMain.handle('claude-login-code', (_event, code: string) => submitClaudeLoginCode(code))
  ipcMain.handle('claude-login-cancel', () => cancelClaudeLogin())
  ipcMain.handle('claude-logout', async () => logoutClaude())
  ipcMain.handle('claude-install-start', () =>
    startClaudeInstall((event) => broadcast('claude-install-event', event))
  )
  ipcMain.handle('claude-install-cancel', () => cancelClaudeInstall())
}
