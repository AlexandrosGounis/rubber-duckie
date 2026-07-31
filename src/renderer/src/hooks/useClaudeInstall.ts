import { useCallback, useEffect, useRef, useState } from 'react'

export type ClaudeInstallPhase = 'idle' | 'running' | 'error'

export interface ClaudeInstallState {
  phase: ClaudeInstallPhase
  lines: string[]
  error: string | null
  start: () => void
  cancel: () => void
}

// Drives the in-app `curl | bash` install of Claude Code; main streams
// installer output over `claude-install-event`.
export function useClaudeInstall(onInstalled: () => void): ClaudeInstallState {
  const [phase, setPhase] = useState<ClaudeInstallPhase>('idle')
  const [lines, setLines] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const onInstalledRef = useRef(onInstalled)
  onInstalledRef.current = onInstalled

  useEffect(() => {
    return window.api.onClaudeInstallEvent((event) => {
      if (event.type === 'log') {
        setLines((prev) => [...prev.slice(-199), event.line])
      } else if (event.type === 'done') {
        if (event.ok) {
          setPhase('idle')
          setLines([])
          onInstalledRef.current()
        } else {
          setPhase('error')
          setError(event.error ?? 'Install failed')
        }
      }
    })
  }, [])

  useEffect(() => {
    return () => {
      void window.api.installClaudeCancel()
    }
  }, [])

  const start = useCallback(() => {
    setError(null)
    setLines([])
    setPhase('running')
    void window.api.installClaudeStart()
  }, [])

  const cancel = useCallback(() => {
    void window.api.installClaudeCancel()
    setPhase('idle')
    setLines([])
  }, [])

  return { phase, lines, error, start, cancel }
}
