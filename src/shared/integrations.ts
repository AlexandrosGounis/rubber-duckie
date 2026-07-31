/**
 * Shared shapes for external task-planner integrations (Asana, Jira, …).
 * The main process owns OAuth and API access; the renderer only ever sees
 * these normalized types over IPC.
 */

export type IntegrationId = 'asana' | 'github' | 'jira' | 'linear' | 'trello'

export interface IntegrationAccount {
  /** Provider-side user id (Asana gid, GitHub login, …). */
  id: string
  name: string | null
  email: string | null
}

export interface IntegrationInfo {
  id: IntegrationId
  name: string
  description: string
  /** False while the provider is a visible placeholder with no wiring yet. */
  available: boolean
  connected: boolean
  account: IntegrationAccount | null
  connectKind: ConnectKind
  /** Present when connectKind === 'credentials': what the connect form asks for. */
  credentialFields?: CredentialField[]
}

/** What the provider calls its work items — drives picker labels and prompt wording. */
export type ExternalTaskKind = 'task' | 'issue' | 'card'

/** A task/issue/card pulled from a connected provider, normalized for the picker. */
export interface ExternalTask {
  /** Provider-scoped id (Asana gid, Jira issue id, GitHub issue id…). */
  id: string
  provider: IntegrationId
  kind: ExternalTaskKind
  /** Human-facing reference, when the provider has one ("#123", "PROJ-42"). */
  key: string | null
  title: string
  /** Long-form description / notes, plain text. Trimmed for transport. */
  notes: string | null
  /** Deep link to the task in the provider's UI. */
  url: string | null
  /** Project / board / repository the item lives in. */
  project: string | null
  section: string | null
  /** ISO date (YYYY-MM-DD) the task is due, if any. */
  dueOn: string | null
}

/** Field descriptor for credential-based connects (e.g. Jira API token). */
export interface CredentialField {
  key: string
  label: string
  placeholder: string
  secret?: boolean
}

/** How a provider's Connect button behaves in the renderer. */
export type ConnectKind = 'oauth' | 'device' | 'credentials'

/**
 * Render an ExternalTask as a prompt preamble so Claude knows exactly which
 * issue it is working on and where to find it. Used by the create flow when
 * a task is linked. Lives in shared/ because both the renderer (preview)
 * and tests use it.
 */
export function taskContextBlock(task: ExternalTask): string {
  const providerName =
    task.provider === 'github'
      ? 'GitHub'
      : task.provider.charAt(0).toUpperCase() + task.provider.slice(1)
  const lines = [
    `You are working on this ${providerName} ${task.kind}:`,
    '',
    `Title: ${task.title}`
  ]
  if (task.key) lines.push(`Reference: ${task.key}`)
  if (task.project) {
    lines.push(`Project: ${task.project}${task.section ? ` › ${task.section}` : ''}`)
  }
  if (task.dueOn) lines.push(`Due: ${task.dueOn}`)
  if (task.url) lines.push(`Link: ${task.url}`)
  if (task.notes && task.notes.trim()) {
    lines.push('', 'Task description:', '"""', task.notes.trim(), '"""')
  }
  return lines.join('\n')
}
