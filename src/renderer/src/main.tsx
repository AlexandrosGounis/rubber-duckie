import './assets/main.css'
import './assets/app.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { OnboardingWindow } from './components/onboarding/OnboardingWindow'

// The onboarding BrowserWindow loads the same bundle with #onboarding.
const isOnboarding = window.location.hash === '#onboarding'

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isOnboarding ? <OnboardingWindow /> : <App />}</StrictMode>
)
