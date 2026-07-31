import type { ExternalTask, IntegrationId, IntegrationInfo } from '../../shared/integrations'
import { connectAsana, fetchAsanaTasks } from './asana'
import { connectGitHub, fetchGitHubIssues, type DeviceCodeInfo } from './github'
import { connectTrello, fetchTrelloCards } from './trello'
import { connectJira, fetchJiraIssues, JIRA_CREDENTIAL_FIELDS } from './jira'
import { getTokens, clearTokens } from './store'

export type { DeviceCodeInfo } from './github'

/** Side-channel events a connect flow can emit mid-flight (GitHub's user code). */
export interface ConnectEvents {
  onDeviceCode?: (info: DeviceCodeInfo) => void
}

/**
 * Provider registry. Asana / GitHub / Trello / Jira are fully wired, each
 * with the connect mechanic its platform actually supports for desktop
 * apps (PKCE, device flow, token-return, API token). Linear stays a
 * placeholder: its OAuth needs a client secret we can't ship.
 */
interface ProviderEntry {
  id: IntegrationId
  name: string
  description: string
  connectKind: IntegrationInfo['connectKind']
  credentialFields?: IntegrationInfo['credentialFields']
  connect?: (params?: Record<string, string>, events?: ConnectEvents) => Promise<unknown>
  fetchTasks?: () => Promise<ExternalTask[]>
}

const PROVIDERS: ProviderEntry[] = [
  {
    id: 'asana',
    name: 'Asana',
    description: 'Pick your assigned tasks straight into new Claude runs.',
    connectKind: 'oauth',
    connect: () => connectAsana(),
    fetchTasks: fetchAsanaTasks
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Open issues assigned to you, across all your repos.',
    connectKind: 'device',
    connect: (_params, events) => connectGitHub(events?.onDeviceCode),
    fetchTasks: fetchGitHubIssues
  },
  {
    id: 'jira',
    name: 'Jira',
    description: 'Your open Jira issues, via an Atlassian API token.',
    connectKind: 'credentials',
    credentialFields: JIRA_CREDENTIAL_FIELDS,
    connect: (params) => connectJira(params),
    fetchTasks: fetchJiraIssues
  },
  {
    id: 'trello',
    name: 'Trello',
    description: 'Open cards assigned to you on your boards.',
    connectKind: 'oauth',
    connect: () => connectTrello(),
    fetchTasks: fetchTrelloCards
  },
  {
    id: 'linear',
    name: 'Linear',
    description: 'Your Linear issues, cycles and triage queue.',
    connectKind: 'oauth'
  }
]

function toInfo(entry: ProviderEntry): IntegrationInfo {
  const tokens = getTokens(entry.id)
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    available: !!entry.connect,
    connected: !!tokens,
    account: tokens?.account ?? null,
    connectKind: entry.connectKind,
    credentialFields: entry.credentialFields
  }
}

export function listIntegrations(): IntegrationInfo[] {
  return PROVIDERS.map(toInfo)
}

export async function connectIntegration(
  id: IntegrationId,
  params?: Record<string, string>,
  events?: ConnectEvents
): Promise<IntegrationInfo> {
  const entry = PROVIDERS.find((p) => p.id === id)
  if (!entry) throw new Error(`Unknown integration: ${id}`)
  if (!entry.connect) throw new Error(`${entry.name} integration is coming soon.`)
  await entry.connect(params, events)
  return toInfo(entry)
}

export function disconnectIntegration(id: IntegrationId): IntegrationInfo {
  const entry = PROVIDERS.find((p) => p.id === id)
  if (!entry) throw new Error(`Unknown integration: ${id}`)
  clearTokens(id)
  return toInfo(entry)
}

/**
 * Fetch tasks from one provider, or every connected provider when `id` is
 * omitted. Per-provider failures are swallowed in the "all" case so one
 * expired token doesn't blank the whole picker.
 */
export async function fetchIntegrationTasks(id?: IntegrationId): Promise<ExternalTask[]> {
  if (id) {
    const entry = PROVIDERS.find((p) => p.id === id)
    if (!entry?.fetchTasks) throw new Error(`No task source for integration: ${id}`)
    return entry.fetchTasks()
  }
  const connected = PROVIDERS.filter((p) => p.fetchTasks && getTokens(p.id))
  const results = await Promise.all(
    connected.map((p) => p.fetchTasks!().catch(() => [] as ExternalTask[]))
  )
  return results.flat()
}
