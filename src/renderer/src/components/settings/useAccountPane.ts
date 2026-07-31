import { useState, useEffect, useCallback } from 'react'
import { useClaudeLogin } from '../../hooks/useClaudeLogin'
import type { ClaudeLoginState } from '../../hooks/useClaudeLogin'
import type { ClaudeStatus, ClaudePingResult } from '../../../../shared/claude'

interface AccountPaneState {
  loading: string | null
  status: ClaudeStatus | null
  defaultCwd: string
  ping: ClaudePingResult | null
  code: string
  setCode: React.Dispatch<React.SetStateAction<string>>
  login: ClaudeLoginState
  loginBusy: boolean
  handleRecheck: () => Promise<void>
  handleTest: () => Promise<void>
  handleSignOut: () => Promise<void>
  handleSetCwd: () => Promise<void>
  handleDeleteAll: () => Promise<void>
}

export function useAccountPane(): AccountPaneState {
  const [loading, setLoading] = useState<string | null>(null)
  const [status, setStatus] = useState<ClaudeStatus | null>(null)
  const [defaultCwd, setDefaultCwd] = useState('')
  const [ping, setPing] = useState<ClaudePingResult | null>(null)
  const [code, setCode] = useState('')

  const refresh = useCallback(async () => {
    const [next, cfg] = await Promise.all([window.api.getClaudeStatus(), window.api.getConfig()])
    setStatus(next)
    setDefaultCwd(cfg.defaultCwd || '')
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const login = useClaudeLogin(
    useCallback(() => {
      setCode('')
      void refresh()
    }, [refresh])
  )

  const handleRecheck = async (): Promise<void> => {
    setLoading('cli')
    await refresh()
    setLoading(null)
  }

  const handleTest = async (): Promise<void> => {
    setLoading('ping')
    setPing(null)
    try {
      setPing(await window.api.pingClaude())
    } finally {
      setLoading(null)
    }
  }

  const handleSignOut = async (): Promise<void> => {
    setLoading('logout')
    await window.api.logoutClaude()
    setPing(null)
    await refresh()
    setLoading(null)
  }

  const handleSetCwd = async (): Promise<void> => {
    const result = await window.api.pickFolder()
    if (!result.canceled && result.path) {
      await window.api.setDefaultCwd(result.path)
      setDefaultCwd(result.path)
    }
  }

  const handleDeleteAll = async (): Promise<void> => {
    await window.api.deleteAllAgents()
  }

  const loginBusy =
    login.phase === 'waiting' || login.phase === 'code' || login.phase === 'verifying'

  return {
    loading,
    status,
    defaultCwd,
    ping,
    code,
    setCode,
    login,
    loginBusy,
    handleRecheck,
    handleTest,
    handleSignOut,
    handleSetCwd,
    handleDeleteAll
  }
}
