// Shared types for Claude CLI status, auth, and the in-app sign-in flow.

export interface ClaudeAuthInfo {
  loggedIn: boolean
  authMethod: string | null
  email: string | null
  subscriptionType: string | null
}

export interface ClaudeStatus {
  installed: boolean
  version: string | null
  path: string | null
  error: string | null
  /** null when the CLI is missing or `claude auth status` produced no JSON. */
  auth: ClaudeAuthInfo | null
  /** installed && signed in — the app is good to run scheduled tasks. */
  ready: boolean
}

export interface ClaudePingResult {
  ok: boolean
  reply: string | null
  durationMs: number | null
  costUsd: number | null
  error: string | null
}

export type ClaudeInstallEvent =
  | { type: 'log'; line: string }
  | { type: 'done'; ok: boolean; path: string | null; error: string | null }

export type ClaudeLoginEvent =
  | { type: 'url'; url: string }
  | { type: 'awaiting-code' }
  | { type: 'success' }
  | { type: 'error'; message: string }
  | { type: 'closed'; code: number | null }
