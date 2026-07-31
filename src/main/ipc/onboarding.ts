import { ipcMain } from 'electron'
import { updateConfig } from '../config'
import {
  getPermissionsStatus,
  promptAccessibility,
  openPrivacySettings,
  type PrivacyPane
} from '../onboarding/permissions'
import { closeOnboarding, isOnboardingGlassActive } from '../onboarding/window'

export function registerOnboardingIpc(): void {
  ipcMain.handle('permissions-status', () => getPermissionsStatus())
  ipcMain.handle('permissions-prompt-accessibility', () => promptAccessibility())
  ipcMain.handle('open-privacy-settings', (_event, pane?: PrivacyPane) => {
    openPrivacySettings(pane)
    return { success: true }
  })
  ipcMain.handle('onboarding-glass', () => isOnboardingGlassActive())
  ipcMain.handle('onboarding-finished', () => {
    updateConfig({ onboardingComplete: true })
    closeOnboarding()
    return { success: true }
  })
}
