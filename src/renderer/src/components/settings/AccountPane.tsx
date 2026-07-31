import { DataTab } from './DataTab'
import { ClaudeStatusRow } from './ClaudeStatusRow'
import { ClaudeLoginFlow } from './ClaudeLoginFlow'
import { useAccountPane } from './useAccountPane'

export function AccountPane({ agentCount }: { agentCount: number }): React.JSX.Element {
  const {
    loading,
    status,
    defaultCwd,
    ping,
    code,
    setCode,
    login,
    loginBusy,
    handleRecheck,
    handleTest,
    handleSignOut,
    handleSetCwd,
    handleDeleteAll
  } = useAccountPane()

  return (
    <>
      <div className="settings-section">
        <h3 className="settings-section-title">Claude</h3>

        <ClaudeStatusRow status={status} />

        <ClaudeLoginFlow login={login} loginBusy={loginBusy} code={code} onCodeChange={setCode} />

        {ping && (
          <div className={ping.ok ? 'settings-cli-ok' : 'settings-cli-fail'}>
            {ping.ok
              ? `✓ Claude replied “${ping.reply}”${ping.durationMs ? ` in ${(ping.durationMs / 1000).toFixed(1)}s` : ''}`
              : `✕ ${ping.error}`}
          </div>
        )}

        <div className="settings-btn-row">
          <button
            className="settings-action-btn"
            onClick={handleRecheck}
            disabled={loading === 'cli'}
          >
            {loading === 'cli' ? 'Checking…' : 'Re-check'}
          </button>
          {status?.ready && (
            <button
              className="settings-action-btn"
              onClick={handleTest}
              disabled={loading === 'ping'}
            >
              {loading === 'ping' ? 'Testing…' : 'Test connection'}
            </button>
          )}
          {status?.ready ? (
            <button
              className="settings-action-btn"
              onClick={handleSignOut}
              disabled={loading === 'logout'}
            >
              {loading === 'logout' ? 'Signing out…' : 'Sign out'}
            </button>
          ) : status?.installed && !loginBusy ? (
            <button className="settings-action-btn" onClick={login.start}>
              Sign in…
            </button>
          ) : loginBusy ? (
            <button className="settings-action-btn" onClick={login.cancel}>
              Cancel sign-in
            </button>
          ) : null}
        </div>
      </div>

      <div className="settings-section">
        <h3 className="settings-section-title">Default working directory</h3>
        <div className="settings-cli-detail">
          {defaultCwd || 'Not set — new tasks default to your home directory.'}
        </div>
        <div className="settings-btn-row">
          <button className="settings-action-btn" onClick={handleSetCwd}>
            Choose folder…
          </button>
        </div>
      </div>

      <DataTab
        loading={loading}
        agentCount={agentCount}
        onExport={() => {}}
        onImport={() => {}}
        onDeleteAll={handleDeleteAll}
      />
    </>
  )
}
