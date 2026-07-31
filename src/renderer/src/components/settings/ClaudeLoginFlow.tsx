import type { ClaudeLoginState } from '../../hooks/useClaudeLogin'

interface ClaudeLoginFlowProps {
  login: ClaudeLoginState
  loginBusy: boolean
  code: string
  onCodeChange: (code: string) => void
}

export function ClaudeLoginFlow({
  login,
  loginBusy,
  code,
  onCodeChange
}: ClaudeLoginFlowProps): React.JSX.Element {
  return (
    <>
      {loginBusy && (
        <div className="settings-login-flow">
          <div className="settings-cli-detail">
            {login.phase === 'verifying' ? 'Verifying your code…' : 'Waiting for browser sign-in…'}
            {login.url && (
              <>
                {' '}
                <a className="settings-link" onClick={() => window.api.openUrl(login.url!)}>
                  Open sign-in page
                </a>
              </>
            )}
          </div>
          {(login.phase === 'code' || login.phase === 'verifying') && (
            <div className="settings-code-row">
              <input
                className="settings-code-input"
                value={code}
                placeholder="Paste code from browser…"
                disabled={login.phase === 'verifying'}
                onChange={(e) => onCodeChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') login.submitCode(code)
                }}
              />
              <button
                className="settings-action-btn"
                onClick={() => login.submitCode(code)}
                disabled={!code.trim() || login.phase === 'verifying'}
              >
                Submit
              </button>
            </div>
          )}
        </div>
      )}
      {login.error && <div className="settings-cli-fail">✕ {login.error}</div>}
    </>
  )
}
