import type { CredentialField, ExternalTask, IntegrationAccount } from '../../shared/integrations'
import { getTokens, setTokens, type StoredTokens } from './store'

// Jira Cloud via an **API token** (id.atlassian.com → Security → API tokens):
// Basic auth with `email:token`. Atlassian's 3LO OAuth needs a client secret a
// desktop app can't ship; API tokens are the supported alternative.

export const JIRA_CREDENTIAL_FIELDS: CredentialField[] = [
  { key: 'site', label: 'Site URL', placeholder: 'https://your-team.atlassian.net' },
  { key: 'email', label: 'Atlassian account email', placeholder: 'you@example.com' },
  { key: 'token', label: 'API token', placeholder: 'paste your API token', secret: true }
]

function normalizeSite(raw: string): string {
  let site = raw.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(site)) site = `https://${site}`
  return site
}

async function jiraGet<T>(site: string, path: string, basicToken: string): Promise<T> {
  const res = await fetch(`${site}${path}`, {
    headers: { Authorization: `Basic ${basicToken}`, Accept: 'application/json' }
  })
  if (res.status === 401 || res.status === 403) {
    throw new Error('Jira rejected the credentials — check the site URL, email and API token.')
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Jira API error (${res.status}): ${text.slice(0, 200)}`)
  }
  return (await res.json()) as T
}

export async function connectJira(params?: Record<string, string>): Promise<StoredTokens> {
  const site = normalizeSite(params?.site ?? '')
  const email = (params?.email ?? '').trim()
  const token = (params?.token ?? '').trim()
  if (!site || site === 'https://' || !email || !token) {
    throw new Error('Site URL, email and API token are all required.')
  }

  const basicToken = Buffer.from(`${email}:${token}`).toString('base64')
  // Validate the credentials before storing anything.
  const me = await jiraGet<{
    accountId: string
    displayName?: string
    emailAddress?: string
  }>(site, '/rest/api/3/myself', basicToken)

  const account: IntegrationAccount = {
    id: me.accountId,
    name: me.displayName ?? null,
    email: me.emailAddress ?? email
  }
  const tokens: StoredTokens = {
    accessToken: basicToken,
    refreshToken: null,
    expiresAt: null,
    account,
    tokenType: 'basic',
    baseUrl: site
  }
  setTokens('jira', tokens)
  return tokens
}

/**
 * Flatten an Atlassian Document Format (ADF) tree to plain text — Jira Cloud
 * returns issue descriptions as ADF JSON, not strings. Exported for tests.
 */
export function adfToText(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null
  const out: string[] = []
  walkAdf(node as AdfNode, out)
  const text = out
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text || null
}

interface AdfNode {
  type?: string
  text?: string
  content?: unknown[]
}

const ADF_BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'listItem',
  'blockquote',
  'codeBlock',
  'rule',
  'mediaGroup',
  'table',
  'tableRow'
])

function walkAdf(node: AdfNode, out: string[]): void {
  if (node.type === 'text' && typeof node.text === 'string') out.push(node.text)
  if (node.type === 'hardBreak') out.push('\n')
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      if (child && typeof child === 'object') walkAdf(child as AdfNode, out)
    }
  }
  if (node.type && ADF_BLOCK_TYPES.has(node.type)) out.push('\n')
}

/** Raw issue shape from the JQL search. Exported for tests. */
export interface JiraIssueRaw {
  id: string
  key: string
  fields?: {
    summary?: string
    description?: unknown
    duedate?: string | null
    project?: { name?: string }
    status?: { name?: string }
  }
}

const NOTES_CAP = 4000

export function normalizeJiraIssue(raw: JiraIssueRaw, site: string): ExternalTask {
  const notes = adfToText(raw.fields?.description)
  return {
    id: raw.id,
    provider: 'jira',
    kind: 'issue',
    key: raw.key,
    title: raw.fields?.summary?.trim() || 'Untitled issue',
    notes: notes ? notes.slice(0, NOTES_CAP) : null,
    url: `${site}/browse/${raw.key}`,
    project: raw.fields?.project?.name ?? null,
    section: raw.fields?.status?.name ?? null,
    dueOn: raw.fields?.duedate ?? null
  }
}

const JQL = 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC'

/** Open issues assigned to the user. */
export async function fetchJiraIssues(): Promise<ExternalTask[]> {
  const stored = getTokens('jira')
  if (!stored || !stored.baseUrl) throw new Error('Jira is not connected.')
  const site = stored.baseUrl
  const result = await jiraGet<{ issues?: JiraIssueRaw[] }>(
    site,
    `/rest/api/3/search/jql?jql=${encodeURIComponent(JQL)}` +
      '&fields=summary,description,duedate,project,status&maxResults=50',
    stored.accessToken
  )
  return (result.issues ?? []).map((i) => normalizeJiraIssue(i, site))
}
