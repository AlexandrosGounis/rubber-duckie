import { useCallback, useState } from 'react'
import type { ClaudeAuthInfo } from '../../../../../shared/claude'
import { useClaudeLogin } from '../../../hooks/useClaudeLogin'

interface SignInStepProps {
  checking: boolean
  auth: ClaudeAuthInfo | null
  onRefresh: () => Promise<void>
  onNext: () => void
}

export function SignInStep({
  checking,
  auth,
  onRefresh,
  onNext
}: SignInStepProps): React.JSX.Element {
  const [code, setCode] = useState('')

  const login = useClaudeLogin(
    useCallback(() => {
      setCode('')
      void onRefresh()
    }, [onRefresh])
  )

  const busy = login.phase === 'waiting' || login.phase === 'code' || login.phase === 'verifying'
  const connected = Boolean(auth?.loggedIn && auth.email)

  return (
    <div className="onboarding-step" key="signin">
      <h2 className="onboarding-step-title">Connect your Claude account</h2>

      {!busy ? (
        <>
          <p className="onboarding-text">
            Sign in with your Claude subscription or Console account. We&apos;ll open your browser,
            approve there and you&apos;re done.
          </p>
          {login.error && <div className="onboarding-error">{login.error}</div>}
          <div className={`onboarding-perm-row${connected ? ' granted' : ''}`}>
            <span className="onboarding-perm-icon">
              {checking ? <span className="verify-spinner" /> : connected ? '✓' : '👤'}
            </span>
            <div className="onboarding-perm-text">
              <div className="onboarding-perm-name">
                {connected ? auth!.email : 'Claude account'}
              </div>
            </div>
            {!checking && (
              <span className={`onboarding-perm-badge${connected ? ' ok' : ''}`}>
                {connected ? 'Connected' : 'Not connected'}
              </span>
            )}
          </div>
          <div className="onboarding-actions">
            {connected ? (
              <button className="btn yellow" onClick={onNext}>
                Next
              </button>
            ) : (
              <>
                <button className="btn glass" onClick={() => void onRefresh()} disabled={checking}>
                  {checking ? 'Checking…' : 'I already signed in'}
                </button>
                <button className="btn yellow" onClick={login.start}>
                  Sign in with Claude
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="onboarding-info">
            <span className="onboarding-info-spinner" />
            {login.phase === 'verifying'
              ? 'Verifying your code…'
              : 'Waiting for you to approve in the browser…'}
          </div>
          {login.url && (
            <div className="onboarding-help-link">
              Browser didn&apos;t open?{' '}
              <a onClick={() => void window.api.openUrl(login.url!)}>Open the sign-in page</a>
            </div>
          )}
          {(login.phase === 'code' || login.phase === 'verifying') && (
            <div className="onboarding-field">
              <label className="onboarding-label">
                If your browser shows a code, paste it here
              </label>
              <div className="onboarding-code-row">
                <input
                  className="onboarding-input"
                  value={code}
                  placeholder="Paste code…"
                  autoFocus
                  disabled={login.phase === 'verifying'}
                  onChange={(e) => setCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') login.submitCode(code)
                  }}
                />
                <button
                  className="btn yellow"
                  onClick={() => login.submitCode(code)}
                  disabled={!code.trim() || login.phase === 'verifying'}
                >
                  Submit
                </button>
              </div>
            </div>
          )}
          <div className="onboarding-actions">
            <button className="btn glass" onClick={login.cancel}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  )
}
