import { useEffect, useRef } from 'react'
import { useClaudeInstall } from '../../../hooks/useClaudeInstall'

const INSTALL_DOCS_URL = 'https://code.claude.com/docs/en/setup'

interface InstallStepProps {
  checking: boolean
  installed: boolean
  onRefresh: () => Promise<void>
  onNext: () => void
}

export function InstallStep({
  checking,
  installed,
  onRefresh,
  onNext
}: InstallStepProps): React.JSX.Element {
  const install = useClaudeInstall(() => void onRefresh())
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [install.lines])

  return (
    <div className="onboarding-step" key="install">
      <h2 className="onboarding-step-title">Install Claude Code</h2>

      {install.phase === 'running' ? (
        <>
          <div className="onboarding-info">
            <span className="onboarding-info-spinner" />
            Installing Claude Code — no terminal needed…
          </div>
          {install.lines.length > 0 && (
            <div className="onboarding-install-log" ref={logRef}>
              {install.lines.join('\n')}
            </div>
          )}
          <div className="onboarding-actions">
            <button className="btn glass" onClick={install.cancel}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="onboarding-text">
            Every task runs through the <code>claude</code> CLI. We can install it for you, no
            calls, nothing else touched.
          </p>
          {install.error && <div className="onboarding-error">{install.error}</div>}
          <div className={`onboarding-perm-row${installed ? ' granted' : ''}`}>
            <span className="onboarding-perm-icon">
              {checking ? <span className="verify-spinner" /> : installed ? '✓' : '📦'}
            </span>
            <div className="onboarding-perm-text">
              <div className="onboarding-perm-name">Claude Code</div>
              {!installed && (
                <div className="onboarding-perm-desc">
                  Prefer to do it manually?{' '}
                  <a onClick={() => void window.api.openUrl(INSTALL_DOCS_URL)}>
                    Check out this link
                  </a>
                </div>
              )}
            </div>
            {!checking && (
              <span className={`onboarding-perm-badge${installed ? ' ok' : ''}`}>
                {installed ? 'Installed' : 'Needed'}
              </span>
            )}
          </div>
          <div className="onboarding-actions">
            {installed ? (
              <button className="btn yellow" onClick={onNext}>
                Next
              </button>
            ) : (
              <>
                <button className="btn glass" onClick={() => void onRefresh()} disabled={checking}>
                  Check again
                </button>
                <button className="btn yellow" onClick={install.start}>
                  {install.error ? 'Try again' : 'Install for me'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
