import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import type { AutomationRule } from '../../shared/automations'

const AUTOMATIONS_FILE = 'automations.json'

function getPath(): string {
  return join(app.getPath('userData'), AUTOMATIONS_FILE)
}

function coerce(raw: unknown): AutomationRule | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.provider !== 'string') return null
  return {
    id: r.id,
    provider: r.provider as AutomationRule['provider'],
    projectFilter: typeof r.projectFilter === 'string' ? r.projectFilter : '',
    cwd: typeof r.cwd === 'string' ? r.cwd : '',
    instructions: typeof r.instructions === 'string' ? r.instructions : '',
    workflowStepIds: Array.isArray(r.workflowStepIds) ? (r.workflowStepIds as string[]) : [],
    timing: r.timing === 'next-morning' ? 'next-morning' : 'immediately',
    enabled: r.enabled !== false,
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
    seenIds: Array.isArray(r.seenIds) ? (r.seenIds as string[]) : [],
    baselined: r.baselined === true,
    lastCheckedAt: typeof r.lastCheckedAt === 'number' ? r.lastCheckedAt : null,
    spawnedCount: typeof r.spawnedCount === 'number' ? r.spawnedCount : 0
  }
}

export function loadAutomations(): AutomationRule[] {
  const path = getPath()
  if (!existsSync(path)) return []
  try {
    const data = JSON.parse(readFileSync(path, 'utf-8'))
    const list = Array.isArray(data) ? data : []
    return list.map(coerce).filter((r): r is AutomationRule => r !== null)
  } catch {
    return []
  }
}

export function saveAutomations(rules: AutomationRule[]): void {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(getPath(), JSON.stringify(rules, null, 2))
}
