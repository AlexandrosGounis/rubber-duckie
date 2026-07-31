import { useEffect, useState } from 'react'
import { Onboarding } from './Onboarding'

export function OnboardingWindow(): React.JSX.Element {
  const [glass, setGlass] = useState(false)

  // Native glass attaches after did-finish-load, which can land after this
  // mount — ask once now and once shortly after.
  useEffect(() => {
    const ask = (): void => {
      window.api
        .getOnboardingGlass()
        .then(setGlass)
        .catch(() => {})
    }
    ask()
    const timer = setTimeout(ask, 600)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className={`onboarding-window${glass ? ' has-native-glass' : ''}`}>
      <Onboarding onComplete={() => void window.api.onboardingFinished()} />
    </div>
  )
}
