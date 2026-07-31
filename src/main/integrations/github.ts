import { shell } from 'electron'
import type { ExternalTask, IntegrationAccount } from '../../shared/integrations'
import { getTokens, setTokens, type StoredTokens } from './store'

// GitHub via the OAuth **device flow** — needs only a client id (no secret,
// no redirect URI): request a device code, open github.com/login/device, poll
// until approved. GITHUB_CLIENT_ID must be an OAuth App with device flow
// enabled; the mock fallback is rejected by GitHub at the first request.

const GITHUB_API = 'https://api.github.com'
const DEVICE_CODE_URL = 'https://github.com/login/device/code'
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token'

function githubClientId(): string {
  return process.env.GITHUB_CLIENT_ID || 'mock-github-client-id'
}

export interface DeviceCodeInfo {
  userCode: string
  verificationUri: string
}

interface DeviceCodeResponse {
  device_code: string
  user_code: string
  verification_uri: string
  expires_in?: number
  interval?: number
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export async function connectGitHub(
  onDeviceCode?: (info: DeviceCodeInfo) => void
): Promise<StoredTokens> {
  const clientId = githubClientId()
  const res = await fetch(DEVICE_CODE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: clientId, scope: 'repo' })
  })
  const dev = (await res.json().catch(() => ({}))) as Partial<DeviceCodeResponse> & {
    error?: string
  }
  if (!res.ok || !dev.device_code || !dev.user_code) {
    throw new Error(
      `GitHub device flow rejected (${res.status}${dev.error ? `: ${dev.error}` : ''}) — check GITHUB_CLIENT_ID and that device flow is enabled on the OAuth app.`
    )
  }

  onDeviceCode?.({ userCode: dev.user_code, verificationUri: dev.verification_uri! })
  shell.openExternal(dev.verification_uri!)

  const deadline = Date.now() + Math.min(dev.expires_in ?? 900, 900) * 1000
  let intervalS = dev.interval ?? 5

  while (Date.now() < deadline) {
    await sleep(intervalS * 1000)
    const poll = await fetch(ACCESS_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        device_code: dev.device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
      })
    })
    const json = (await poll.json().catch(() => ({}))) as {
      access_token?: string
      error?: string
      error_description?: string
    }
    if (json.access_token) {
      const account = await fetchGitHubUser(json.access_token).catch(() => null)
      const tokens: StoredTokens = {
        accessToken: json.access_token,
        refreshToken: null,
        expiresAt: null,
        account,
        tokenType: 'bearer'
      }
      setTokens('github', tokens)
      return tokens
    }
    if (json.error === 'authorization_pending') continue
    if (json.error === 'slow_down') {
      intervalS += 5
      continue
    }
    throw new Error(json.error_description || json.error || 'GitHub authorization failed.')
  }
  throw new Error('Timed out waiting for GitHub authorization.')
}

async function githubGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  })
  if (res.status === 401) throw new Error('GitHub session expired — reconnect in Settings.')
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`GitHub API error (${res.status}): ${text.slice(0, 200)}`)
  }
  return (await res.json()) as T
}

async function fetchGitHubUser(accessToken: string): Promise<IntegrationAccount | null> {
  const user = await githubGet<{ login: string; name?: string | null; email?: string | null }>(
    '/user',
    accessToken
  )
  return { id: user.login, name: user.name ?? user.login, email: user.email ?? null }
}

/** Raw shape from GET /issues. Exported for tests. */
export interface GitHubIssueRaw {
  id: number
  number: number
  title?: string
  body?: string | null
  html_url?: string
  /** Present when the "issue" is actually a PR — we skip those. */
  pull_request?: unknown
  repository?: { full_name?: string }
}

const NOTES_CAP = 4000

export function normalizeGitHubIssue(raw: GitHubIssueRaw): ExternalTask {
  const notes = (raw.body ?? '').trim()
  return {
    id: String(raw.id),
    provider: 'github',
    kind: 'issue',
    key: `#${raw.number}`,
    title: raw.title?.trim() || 'Untitled issue',
    notes: notes ? notes.slice(0, NOTES_CAP) : null,
    url: raw.html_url ?? null,
    project: raw.repository?.full_name ?? null,
    section: null,
    dueOn: null
  }
}

/** Open issues assigned to the user, across all repos they can see. */
export async function fetchGitHubIssues(): Promise<ExternalTask[]> {
  const stored = getTokens('github')
  if (!stored) throw new Error('GitHub is not connected.')
  const issues = await githubGet<GitHubIssueRaw[]>(
    '/issues?filter=assigned&state=open&per_page=50&sort=updated',
    stored.accessToken
  )
  return issues.filter((i) => !i.pull_request).map(normalizeGitHubIssue)
}
