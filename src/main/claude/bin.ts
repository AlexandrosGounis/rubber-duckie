import { existsSync } from 'fs'
import { homedir } from 'os'
import { join, delimiter } from 'path'

// GUI-launched .apps get a minimal PATH (/usr/bin:/bin:...) that misses the
// native installer's ~/.local/bin — resolve the binary ourselves and hand
// children an augmented PATH so every spawn works outside a dev shell.
const EXTRA_DIRS = [
  join(homedir(), '.local', 'bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(homedir(), '.npm-global', 'bin'),
  join(homedir(), 'bin')
]

export function spawnPath(): string {
  const parts = (process.env.PATH || '').split(delimiter).filter(Boolean)
  for (const dir of EXTRA_DIRS) if (!parts.includes(dir)) parts.push(dir)
  return parts.join(delimiter)
}

export function spawnEnv(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...process.env, PATH: spawnPath(), ...extra }
}

export function resolveClaudeBin(): string | null {
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude'
  for (const dir of spawnPath().split(delimiter)) {
    const candidate = join(dir, exe)
    if (existsSync(candidate)) return candidate
  }
  return null
}

export function claudeBin(): string {
  return resolveClaudeBin() ?? 'claude'
}
