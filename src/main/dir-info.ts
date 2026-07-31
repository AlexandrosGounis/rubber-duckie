import { existsSync, mkdirSync, readdirSync, statSync } from 'fs'
import { basename, dirname, join } from 'path'

export interface DirInfo {
  exists: boolean
  suggestions: string[]
}

const MAX_SUGGESTIONS = 8

export function dirInfo(path: string): DirInfo {
  let exists = false
  try {
    exists = statSync(path).isDirectory()
  } catch {
    exists = false
  }

  const browsingInto = path.endsWith('/')
  const parent = browsingInto ? path : dirname(path)
  const prefix = browsingInto ? '' : basename(path).toLowerCase()

  let suggestions: string[] = []
  try {
    suggestions = readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => (name.startsWith('.') ? prefix.startsWith('.') : true))
      .filter((name) => name.toLowerCase().startsWith(prefix))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => join(parent, name))
      .filter((full) => full !== path)
      .slice(0, MAX_SUGGESTIONS)
  } catch {
    suggestions = []
  }

  return { exists, suggestions }
}

export function ensureDir(path: string): boolean {
  if (!path) return false
  try {
    if (!existsSync(path)) mkdirSync(path, { recursive: true })
    return true
  } catch {
    return false
  }
}
