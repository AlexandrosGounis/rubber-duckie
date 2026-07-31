import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import type { IntegrationAccount, IntegrationId } from '../../shared/integrations'

/**
 * Token persistence for connected integrations. One JSON file in userData
 * (`integrations.json`) keyed by provider id.
 *
 * Tokens are stored in plaintext alongside the rest of the app's userData
 * (same trust level as agents.json / Claude's own credentials cache).
 */

export interface StoredTokens {
  accessToken: string
  refreshToken: string | null
  /** Unix ms when accessToken expires. Null = unknown / non-expiring. */
  expiresAt: number | null
  account: IntegrationAccount | null
  /** How accessToken goes on the wire. Default 'bearer'. Jira uses 'basic'. */
  tokenType?: 'bearer' | 'basic'
  /** Provider site base URL for self-addressed APIs (Jira: https://you.atlassian.net). */
  baseUrl?: string | null
}

type TokenFile = Partial<Record<IntegrationId, StoredTokens>>

const TOKEN_FILE = 'integrations.json'

function tokenPath(): string {
  return join(app.getPath('userData'), TOKEN_FILE)
}

function readAll(): TokenFile {
  const path = tokenPath()
  if (!existsSync(path)) return {}
  try {
    return JSON.parse(readFileSync(path, 'utf-8'))
  } catch {
    return {}
  }
}

function writeAll(file: TokenFile): void {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(tokenPath(), JSON.stringify(file, null, 2))
}

export function getTokens(id: IntegrationId): StoredTokens | null {
  return readAll()[id] ?? null
}

export function setTokens(id: IntegrationId, tokens: StoredTokens): void {
  const file = readAll()
  file[id] = tokens
  writeAll(file)
}

export function clearTokens(id: IntegrationId): void {
  const file = readAll()
  delete file[id]
  writeAll(file)
}
