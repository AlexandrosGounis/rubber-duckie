import { useState, useEffect, useMemo, useCallback } from 'react'
import type { ExternalTask, IntegrationId, IntegrationInfo } from '../../../../shared/integrations'
import { BrandIcon } from '../../assets/icons/BrandIcons'
import { XIcon } from '../../assets/icons/AppIcons'

interface IssuePickerProps {
  linked: ExternalTask | null
  onPick: (task: ExternalTask | null) => void
  /** Open Settings on the Integrations pane (shown when nothing is connected). */
  onOpenSettings?: () => void
}

interface TaskGroup {
  groupKey: string
  provider: IntegrationId
  /** Project / board / repo label; falls back to the provider name. */
  label: string
  tasks: ExternalTask[]
}

/**
 * Issue picker for the create-task flow. Loads every connected planner's
 * open items (GitHub issues, Asana tasks, Jira issues, Trello cards),
 * groups them by project/board/repo, filters live as you type, and
 * collapses to a "linked task" card once one is chosen.
 */
export function IssuePicker({
  linked,
  onPick,
  onOpenSettings
}: IssuePickerProps): React.JSX.Element {
  const [integrations, setIntegrations] = useState<IntegrationInfo[] | null>(null)
  const [tasks, setTasks] = useState<ExternalTask[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [providerTab, setProviderTab] = useState<IntegrationId | 'all'>('all')

  const connected = useMemo(() => (integrations ?? []).filter((i) => i.connected), [integrations])

  const loadTasks = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await window.api.fetchIntegrationTasks()
      if (result.success) setTasks(result.tasks)
      else setError(result.error ?? 'Could not load tasks.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    window.api.listIntegrations().then((list) => {
      if (cancelled) return
      setIntegrations(list)
      if (list.some((i) => i.connected)) loadTasks()
    })
    return () => {
      cancelled = true
    }
  }, [loadTasks])

  const filtered = useMemo(() => {
    if (!tasks) return []
    const byProvider =
      providerTab === 'all' ? tasks : tasks.filter((t) => t.provider === providerTab)
    const q = query.trim().toLowerCase()
    if (!q) return byProvider
    return byProvider.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.key ?? '').toLowerCase().includes(q) ||
        (t.project ?? '').toLowerCase().includes(q) ||
        (t.notes ?? '').toLowerCase().includes(q)
    )
  }, [tasks, query, providerTab])

  // Group by provider + project/board/repo, providers in connect order.
  const groups = useMemo((): TaskGroup[] => {
    const map = new Map<string, TaskGroup>()
    for (const task of filtered) {
      const label = task.project ?? providerLabel(task.provider)
      const groupKey = `${task.provider}::${label}`
      let group = map.get(groupKey)
      if (!group) {
        group = { groupKey, provider: task.provider, label, tasks: [] }
        map.set(groupKey, group)
      }
      group.tasks.push(task)
    }
    return Array.from(map.values())
  }, [filtered])

  // ── Linked: collapsed card ───────────────────────────────────
  if (linked) {
    return (
      <div className="issue-linked-card">
        <span className="issue-linked-icon">
          <BrandIcon id={linked.provider} size={22} />
        </span>
        <div className="issue-linked-info">
          <div className="issue-linked-title">
            {linked.key && <span className="issue-key">{linked.key}</span>}
            {linked.title}
          </div>
          <div className="issue-linked-meta">
            {linked.project && <span className="issue-pill">{linked.project}</span>}
            {linked.dueOn && <span className="issue-due">due {linked.dueOn}</span>}
            {linked.url && (
              <button
                type="button"
                className="issue-link-out"
                onClick={() => window.api.openUrl(linked.url!)}
              >
                Open in {providerLabel(linked.provider)} ↗
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          className="issue-unlink-btn"
          title="Unlink this task"
          onClick={() => onPick(null)}
        >
          <XIcon size={14} />
        </button>
      </div>
    )
  }

  // ── Nothing connected yet ────────────────────────────────────
  if (integrations !== null && connected.length === 0) {
    return (
      <div className="issue-picker-empty">
        <span className="issue-picker-empty-icons">
          <BrandIcon id="asana" size={18} />
          <BrandIcon id="github" size={18} />
          <BrandIcon id="jira" size={18} />
          <BrandIcon id="trello" size={18} />
        </span>
        <span className="issue-picker-empty-text">
          Connect a task planner to start from a real issue.
        </span>
        <button type="button" className="issue-picker-empty-btn" onClick={onOpenSettings}>
          Open Settings
        </button>
      </div>
    )
  }

  // ── Picker ───────────────────────────────────────────────────
  return (
    <div className="issue-picker">
      {connected.length > 1 && (
        <div className="issue-provider-tabs">
          <button
            type="button"
            className={`issue-provider-tab${providerTab === 'all' ? ' selected' : ''}`}
            onClick={() => setProviderTab('all')}
          >
            All
          </button>
          {connected.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`issue-provider-tab${providerTab === i.id ? ' selected' : ''}`}
              onClick={() => setProviderTab(i.id)}
            >
              <BrandIcon id={i.id} size={13} />
              {i.name}
            </button>
          ))}
        </div>
      )}

      <div className="issue-picker-toolbar">
        <input
          className="issue-search-input"
          type="text"
          placeholder="Search issues, tasks and cards…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className="issue-refresh-btn"
          onClick={loadTasks}
          disabled={loading}
          title="Refresh"
        >
          {loading ? <span className="feed-action-spinner" /> : '↻'}
        </button>
      </div>

      {error ? (
        <div className="issue-picker-status issue-picker-error">{error}</div>
      ) : tasks === null || (loading && tasks.length === 0) ? (
        <div className="issue-picker-status">Loading your assigned work…</div>
      ) : groups.length === 0 ? (
        <div className="issue-picker-status">
          {query ? 'Nothing matches your search.' : 'No open items assigned to you. Lucky you!'}
        </div>
      ) : (
        <div className="issue-groups">
          {groups.map((group) => (
            <div key={group.groupKey} className="issue-group">
              <div className="issue-group-header">
                <BrandIcon id={group.provider} size={13} />
                <span className="issue-group-label">{group.label}</span>
                <span className="issue-group-count">{group.tasks.length}</span>
              </div>
              <ul className="issue-list">
                {group.tasks.slice(0, 40).map((task) => (
                  <li key={`${task.provider}-${task.id}`}>
                    <button type="button" className="issue-row" onClick={() => onPick(task)}>
                      {task.key && <span className="issue-key">{task.key}</span>}
                      <span className="issue-row-title">{task.title}</span>
                      {task.dueOn && <span className="issue-due">{task.dueOn}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function providerLabel(id: IntegrationId): string {
  if (id === 'github') return 'GitHub'
  return id.charAt(0).toUpperCase() + id.slice(1)
}
