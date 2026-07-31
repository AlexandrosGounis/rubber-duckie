import { shell, systemPreferences } from 'electron'
import { mac } from '../computer/native'
import type { PermissionsStatus } from '../../shared/permissions'

// DUCKIE_FAKE_PERMS=denied simulates a revoked Accessibility grant; calling
// promptAccessibility "grants" it a few seconds later so the live re-check
// path can be demoed.
const isFake = (): boolean => process.env.DUCKIE_FAKE_PERMS === 'denied'
let fakePromptedAt: number | null = null

export function getPermissionsStatus(): PermissionsStatus {
  if (process.platform !== 'darwin') {
    return { platform: process.platform, accessibility: true, nativeAddon: false }
  }
  if (isFake()) {
    const granted = fakePromptedAt !== null && Date.now() - fakePromptedAt > 4000
    return { platform: 'darwin', accessibility: granted, nativeAddon: mac.available() }
  }
  const native = mac.available()
  const accessibility = native
    ? mac.hasAccessibility()
    : systemPreferences.isTrustedAccessibilityClient(false)
  return { platform: 'darwin', accessibility, nativeAddon: native }
}

export function promptAccessibility(): PermissionsStatus {
  if (process.platform === 'darwin') {
    if (isFake()) {
      if (fakePromptedAt === null) fakePromptedAt = Date.now()
    } else if (mac.available()) {
      mac.promptAccessibility()
    } else {
      systemPreferences.isTrustedAccessibilityClient(true)
    }
  }
  return getPermissionsStatus()
}

const PRIVACY_PANES = {
  accessibility: 'Privacy_Accessibility',
  'input-monitoring': 'Privacy_ListenEvent',
  'screen-recording': 'Privacy_ScreenCapture'
} as const

export type PrivacyPane = keyof typeof PRIVACY_PANES

export function openPrivacySettings(pane: PrivacyPane = 'accessibility'): void {
  if (process.platform !== 'darwin') return
  void shell.openExternal(
    `x-apple.systempreferences:com.apple.preference.security?${PRIVACY_PANES[pane]}`
  )
}
