import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'

export interface NousConfig {
  onboardingComplete?: boolean
  defaultCwd?: string
}

const CONFIG_FILE = 'config.json'

function getConfigPath(): string {
  return join(app.getPath('userData'), CONFIG_FILE)
}

export function readConfig(): NousConfig {
  const path = getConfigPath()
  if (!existsSync(path)) return {}
  try {
    const disk = JSON.parse(readFileSync(path, 'utf-8'))
    return {
      onboardingComplete: disk.onboardingComplete,
      defaultCwd: disk.defaultCwd
    }
  } catch {
    return {}
  }
}

export function writeConfig(config: NousConfig): void {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2))
}

export function updateConfig(updates: Partial<NousConfig>): void {
  writeConfig({ ...readConfig(), ...updates })
}
