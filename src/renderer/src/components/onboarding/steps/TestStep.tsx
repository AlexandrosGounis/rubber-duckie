import { useState } from 'react'

interface TestStepProps {
  onFinish: () => void
}

export function TestStep({ onFinish }: TestStepProps): React.JSX.Element {
  const [finishing, setFinishing] = useState(false)

  const handleFinish = (): void => {
    setFinishing(true)
    onFinish()
  }

  return (
    <div className="onboarding-step" key="test">
      <h2 className="onboarding-step-title">You&apos;re all set 🎉</h2>

      <p className="onboarding-text">
        The duck floats on your screen. <br />
        Say what you need, and it gets to work.
      </p>

      <div className="onboarding-actions">
        <button className="btn yellow" onClick={handleFinish} disabled={finishing}>
          {finishing ? 'Starting…' : 'Start the duck'}
        </button>
      </div>
    </div>
  )
}
