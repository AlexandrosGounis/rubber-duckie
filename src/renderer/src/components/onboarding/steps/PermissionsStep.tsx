import type { PermissionsStatus } from '../../../../../shared/permissions'

interface PermissionsStepProps {
  perms: PermissionsStatus
  onPrompt: () => void
  onNext: () => void
}

export function PermissionsStep({
  perms,
  onPrompt,
  onNext
}: PermissionsStepProps): React.JSX.Element {
  const granted = perms.accessibility
  return (
    <div className="onboarding-step" key="permissions">
      <h2 className="onboarding-step-title">The duck needs access</h2>
      <p className="onboarding-text">
        Rubber Duckie moves your mouse and types for you. <br />
        Grant access: <strong>Settings → Privacy &amp; Security → Accessibility</strong>
      </p>

      <div className={`onboarding-perm-row${granted ? ' granted' : ''}`}>
        <span className="onboarding-perm-icon">{granted ? '✓' : '🖱️'}</span>
        <div className="onboarding-perm-text">
          <div className="onboarding-perm-name">Control keyboard &amp; mouse</div>
          {/* s */}
        </div>
        <span className={`onboarding-perm-badge${granted ? ' ok' : ''}`}>
          {granted ? 'Granted' : 'Needed'}
        </span>
      </div>

      <div className="onboarding-actions">
        {granted ? (
          <button className="btn yellow" onClick={onNext}>
            Next
          </button>
        ) : (
          <>
            <button
              className="btn glass"
              onClick={() => void window.api.openPrivacySettings('accessibility')}
            >
              Open System Settings
            </button>
            <button className="btn yellow" onClick={onPrompt}>
              Grant access
            </button>
          </>
        )}
      </div>
    </div>
  )
}
