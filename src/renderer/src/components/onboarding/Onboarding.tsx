import { useCallback, useEffect, useState } from 'react'
import type { ClaudeStatus } from '../../../../shared/claude'
import type { PermissionsStatus } from '../../../../shared/permissions'
import { PermissionsStep } from './steps/PermissionsStep'
import { InstallStep } from './steps/InstallStep'
import { SignInStep } from './steps/SignInStep'
import { TestStep } from './steps/TestStep'
import './onboarding.css'

interface OnboardingProps {
  onComplete: () => void
}

// 0 = permissions, 1 = install, 2 = sign in, 3 = ready
type Step = 0 | 1 | 2 | 3

function stepFor(perms: PermissionsStatus | null, status: ClaudeStatus | null): Step {
  if (!perms?.accessibility) return 0
  if (!status?.installed) return 1
  if (!status.ready) return 2
  return 3
}

export function Onboarding({ onComplete }: OnboardingProps): React.JSX.Element {
  const [perms, setPerms] = useState<PermissionsStatus | null>(null)
  const [status, setStatus] = useState<ClaudeStatus | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [checking, setChecking] = useState(false)
  // User-paced wizard: each passing step offers a single Next. null until the
  // first status check lands us on the first incomplete step.
  const [step, setStep] = useState<Step | null>(null)

  const refresh = useCallback(async () => {
    setChecking(true)
    try {
      const [p, s] = await Promise.all([
        window.api.permissionsStatus(),
        window.api.getClaudeStatus()
      ])
      setPerms(p)
      setStatus(s)
    } finally {
      setLoaded(true)
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (!loaded || step !== null) return
    setStep(stepFor(perms, status))
  }, [loaded, step, perms, status])

  const next = useCallback(() => {
    setStep((s) => (s === null ? s : (Math.min(3, s + 1) as Step)))
  }, [])

  // Entering a step re-checks real state so its status row is never stale.
  useEffect(() => {
    if (step === null || step === 0) return
    void refresh()
  }, [step, refresh])

  // Live re-check: granting Accessibility in System Settings flips the badge
  // (and unlocks Next) without the user clicking anything.
  useEffect(() => {
    if (!loaded || step !== 0) return
    const timer = setInterval(() => {
      window.api
        .permissionsStatus()
        .then(setPerms)
        .catch(() => {})
    }, 1500)
    return () => clearInterval(timer)
  }, [loaded, step])

  return (
    <div className="onboarding-overlay">
      <div className="onboarding-card" onClick={(e) => e.stopPropagation()}>
        <div className="onboarding-header">
          <div className="onboarding-icon">🐤</div>
          <h1 className="onboarding-title">Rubber Duckie</h1>
        </div>

        {!loaded || step === null ? (
          <div className="onboarding-verify-spinner-row">
            <span className="verify-spinner" />
            <span className="onboarding-verify-spinner-text">Checking your setup…</span>
          </div>
        ) : (
          <>
            {step === 0 && perms && (
              <PermissionsStep
                perms={perms}
                onPrompt={() => void window.api.promptAccessibility().then(setPerms)}
                onNext={next}
              />
            )}
            {step === 1 && (
              <InstallStep
                checking={checking}
                installed={status?.installed ?? false}
                onRefresh={refresh}
                onNext={next}
              />
            )}
            {step === 2 && (
              <SignInStep
                checking={checking}
                auth={status?.auth ?? null}
                onRefresh={refresh}
                onNext={next}
              />
            )}
            {step === 3 && <TestStep onFinish={onComplete} />}
          </>
        )}
      </div>
    </div>
  )
}
