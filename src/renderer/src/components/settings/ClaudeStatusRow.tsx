import type { ClaudeStatus } from '../../../../shared/claude'

export function ClaudeStatusRow({ status }: { status: ClaudeStatus | null }): React.JSX.Element {
  if (!status) {
    return <div className="settings-cli-detail">Checking…</div>
  }
  if (!status.installed) {
    return (
      <div className="settings-claude-row">
        <span className="settings-status-dot fail" />
        <div>
          <div className="settings-claude-line">Not installed</div>
          <div className="settings-cli-detail">
            Install <code>@anthropic-ai/claude-code</code>, then re-check.
          </div>
        </div>
      </div>
    )
  }
  if (status.auth?.loggedIn) {
    return (
      <div className="settings-claude-row">
        <span className="settings-status-dot ok" />
        <div>
          <div className="settings-claude-line">
            Connected — {status.auth.email || 'signed in'}
            {status.auth.subscriptionType && (
              <span className="settings-plan-badge">{status.auth.subscriptionType}</span>
            )}
          </div>
          <div className="settings-cli-detail">
            {status.version}
            {status.path ? ` · ${status.path}` : ''}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="settings-claude-row">
      <span className="settings-status-dot warn" />
      <div>
        <div className="settings-claude-line">Installed, but not signed in</div>
        <div className="settings-cli-detail">
          {status.version}
          {status.path ? ` · ${status.path}` : ''}
        </div>
      </div>
    </div>
  )
}
