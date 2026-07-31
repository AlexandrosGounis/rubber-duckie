import { useCallback, useEffect, useRef, useState } from 'react'

export type ClaudeLoginPhase = 'idle' | 'waiting' | 'code' | 'verifying' | 'error'

export interface ClaudeLoginState {
  phase: ClaudeLoginPhase
  url: string | null
  error: string | null
  start: () => void
  cancel: () => void
  submitCode: (code: string) => void
}

/**
 * Drives the in-app `claude auth login` flow (used by Onboarding and
 * Settings). Main spawns the CLI and streams progress over
 * `claude-login-event`; on success the provided callback fires so the host
 * can re-check status.
 */
export function useClaudeLogin(onSuccess: () => void): ClaudeLoginState {
  const [phase, setPhase] = useState<ClaudeLoginPhase>('idle')
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const onSuccessRef = useRef(onSuccess)
  onSuccessRef.current = onSuccess

  useEffect(() => {
    return window.api.onClaudeLoginEvent((event) => {
      switch (event.type) {
        case 'url':
          setUrl(event.url)
          break
        case 'awaiting-code':
          setPhase('code')
          break
        case 'success':
          setPhase('idle')
          setUrl(null)
          setError(null)
          onSuccessRef.current()
          break
        case 'error':
          setPhase('error')
          setError(event.message)
          break
        case 'closed':
          // The CLI exited without credentials landing (user closed the
          // browser, bad code, …). Ignore if we already finished.
          if (phaseRef.current !== 'idle') {
            setPhase('error')
            setError('Sign-in didn’t complete. Try again.')
          }
          break
      }
    })
  }, [])

  // Abandon any in-flight login when the host component unmounts.
  useEffect(() => {
    return () => {
      window.api.cancelClaudeLogin()
    }
  }, [])

  const start = useCallback(() => {
    setError(null)
    setUrl(null)
    setPhase('waiting')
    window.api.startClaudeLogin()
  }, [])

  const cancel = useCallback(() => {
    window.api.cancelClaudeLogin()
    setPhase('idle')
    setUrl(null)
    setError(null)
  }, [])

  const submitCode = useCallback((code: string) => {
    if (!code.trim()) return
    setPhase('verifying')
    window.api.submitClaudeLoginCode(code)
  }, [])

  return { phase, url, error, start, cancel, submitCode }
}
