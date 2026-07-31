import type { ExternalTask, IntegrationAccount } from '../../shared/integrations'
import { runPkceFlow, refreshAccessToken, type OAuthProviderConfig } from './oauth'
import { getTokens, setTokens, type StoredTokens } from './store'

// Asana via OAuth PKCE (no client secret). The mock ASANA_CLIENT_ID fallback
// exercises the flow end-to-end but Asana rejects it at the consent screen.

const ASANA_API = 'https://app.asana.com/api/1.0'

/** Loopback port registered as the redirect URI on the Asana app. */
export const ASANA_OAUTH_PORT = 51703

// Built per call (not at module scope) so the clientId is read after dotenv
// has populated process.env — imports run before `config()` does.
export function asanaOAuthConfig(): OAuthProviderConfig {
  return {
    authorizeUrl: 'https://app.asana.com/-/oauth_authorize',
    tokenUrl: 'https://app.asana.com/-/oauth_token',
    clientId: process.env.ASANA_CLIENT_ID || 'mock-asana-client-id',
    port: ASANA_OAUTH_PORT,
    scopes: 'default'
  }
}

interface AsanaUserData {
  gid?: string
  name?: string
  email?: string
}

/** Run the interactive OAuth flow and persist the resulting tokens. */
export async function connectAsana(): Promise<StoredTokens> {
  const result = await runPkceFlow(asanaOAuthConfig())
  // Asana's token response embeds the authorizing user under `data`.
  const user = (result.raw.data ?? {}) as AsanaUserData
  let account: IntegrationAccount | null = user.gid
    ? { id: user.gid, name: user.name ?? null, email: user.email ?? null }
    : null
  if (!account) {
    account = await fetchMe(result.accessToken).catch(() => null)
  }
  const tokens: StoredTokens = {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.expiresAt,
    account
  }
  setTokens('asana', tokens)
  return tokens
}

async function fetchMe(accessToken: string): Promise<IntegrationAccount | null> {
  const me = await asanaGet<{ gid: string; name?: string; email?: string }>(
    '/users/me?opt_fields=name,email',
    accessToken
  )
  return me ? { id: me.gid, name: me.name ?? null, email: me.email ?? null } : null
}

/** Return a live access token, refreshing through the stored refresh token when expired. */
async function liveAccessToken(): Promise<string> {
  const stored = getTokens('asana')
  if (!stored) throw new Error('Asana is not connected.')
  const expiringSoon = stored.expiresAt != null && stored.expiresAt - Date.now() < 60_000
  if (!expiringSoon) return stored.accessToken
  if (!stored.refreshToken) return stored.accessToken // hope, then 401 loudly
  const refreshed = await refreshAccessToken(asanaOAuthConfig(), stored.refreshToken)
  setTokens('asana', { ...stored, ...refreshed, account: stored.account })
  return refreshed.accessToken
}

async function asanaGet<T>(path: string, accessToken: string): Promise<T | null> {
  const res = await fetch(`${ASANA_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
  })
  if (res.status === 401) throw new Error('Asana session expired — reconnect in Settings.')
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Asana API error (${res.status}): ${text.slice(0, 200)}`)
  }
  const json = (await res.json()) as { data?: T }
  return json.data ?? null
}

/** Raw task shape requested via opt_fields. Exported for tests. */
export interface AsanaTaskRaw {
  gid: string
  name?: string
  notes?: string
  due_on?: string | null
  permalink_url?: string
  completed?: boolean
  memberships?: Array<{
    project?: { name?: string } | null
    section?: { name?: string } | null
  }>
}

const NOTES_CAP = 4000

export function normalizeAsanaTask(raw: AsanaTaskRaw): ExternalTask {
  const membership = raw.memberships?.find((m) => m.project?.name) ?? raw.memberships?.[0]
  const notes = (raw.notes ?? '').trim()
  return {
    id: raw.gid,
    provider: 'asana',
    kind: 'task',
    key: null,
    title: raw.name?.trim() || 'Untitled task',
    notes: notes ? notes.slice(0, NOTES_CAP) : null,
    url: raw.permalink_url ?? null,
    project: membership?.project?.name ?? null,
    section: membership?.section?.name ?? null,
    dueOn: raw.due_on ?? null
  }
}

const TASK_OPT_FIELDS =
  'name,notes,due_on,permalink_url,completed,memberships.project.name,memberships.section.name'
const MAX_WORKSPACES = 3
const TASKS_PER_WORKSPACE = 50

/** Open assigned tasks across the first few workspaces — plenty for a picker. */
export async function fetchAsanaTasks(): Promise<ExternalTask[]> {
  const accessToken = await liveAccessToken()
  const me = await asanaGet<{ gid: string; workspaces?: Array<{ gid: string; name: string }> }>(
    '/users/me?opt_fields=workspaces.name',
    accessToken
  )
  const workspaces = (me?.workspaces ?? []).slice(0, MAX_WORKSPACES)

  const all: ExternalTask[] = []
  for (const ws of workspaces) {
    const tasks = await asanaGet<AsanaTaskRaw[]>(
      `/tasks?assignee=me&workspace=${ws.gid}&completed_since=now` +
        `&limit=${TASKS_PER_WORKSPACE}&opt_fields=${encodeURIComponent(TASK_OPT_FIELDS)}`,
      accessToken
    )
    for (const raw of tasks ?? []) {
      if (raw.completed) continue
      all.push(normalizeAsanaTask(raw))
    }
  }
  return all
}
