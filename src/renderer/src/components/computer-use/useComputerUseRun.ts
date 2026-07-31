import { useState, useEffect, useRef, useCallback } from 'react'
import type { ComputerEvent } from '../../../../shared/computer'

export interface LogLine {
  id: number
  kind:
    | 'step'
    | 'thought'
    | 'action'
    | 'ok'
    | 'bad'
    | 'done'
    | 'fail'
    | 'error'
    | 'sys'
    | 'ask'
    | 'you'
  text: string
  sub?: string
}

export interface Pending {
  question: string
  options?: string[]
}

export type Phase = 'input' | 'running' | 'finished'

interface ComputerUseRun {
  task: string
  setTask: React.Dispatch<React.SetStateAction<string>>
  phase: Phase
  setPhase: React.Dispatch<React.SetStateAction<Phase>>
  lines: LogLine[]
  setLines: React.Dispatch<React.SetStateAction<LogLine[]>>
  hasPermission: boolean | null
  pending: Pending | null
  trace: string[]
  showTrace: boolean
  setShowTrace: React.Dispatch<React.SetStateAction<boolean>>
  copied: boolean
  start: () => Promise<void>
  stop: () => Promise<void>
  copyTrace: () => Promise<void>
}

export function useComputerUseRun(): ComputerUseRun {
  const [task, setTask] = useState('')
  const [phase, setPhase] = useState<Phase>('input')
  const [lines, setLines] = useState<LogLine[]>([])
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [trace, setTrace] = useState<string[]>([])
  const [showTrace, setShowTrace] = useState(false)
  const [copied, setCopied] = useState(false)
  const idRef = useRef(0)

  const push = useCallback((line: Omit<LogLine, 'id'>) => {
    setLines((prev) => [...prev, { ...line, id: idRef.current++ }])
  }, [])

  useEffect(() => {
    window.api
      .computerUseStatus()
      .then((s) => {
        setHasPermission(s.hasAccessibility)
        if (s.running) setPhase('running')
      })
      .catch(() => setHasPermission(null))
  }, [])

  useEffect(() => {
    return window.api.onComputerUseEvent((event: ComputerEvent) => {
      switch (event.type) {
        case 'started':
          setPhase('running')
          push({ kind: 'sys', text: `Goal: ${event.task}` })
          break
        case 'iteration':
          push({
            kind: 'step',
            text: `Step ${event.n} — reading ${event.app}`,
            sub: `${event.elementCount} elements on screen`
          })
          break
        case 'trace':
          setTrace((prev) => [...prev, event.line])
          break
        case 'thinking':
          push({ kind: 'thought', text: 'Claude is deciding the next move…' })
          break
        case 'action':
          push({
            kind: 'action',
            text: event.detail,
            sub: event.thought
          })
          break
        case 'executed':
          push({ kind: event.ok ? 'ok' : 'bad', text: event.result })
          break
        case 'ask':
          push({ kind: 'ask', text: event.question })
          setPending({ question: event.question, options: event.options })
          break
        case 'answer':
          push({ kind: 'you', text: event.answer })
          setPending(null)
          break
        case 'done':
          push({ kind: 'done', text: event.summary })
          break
        case 'failed':
          push({ kind: 'fail', text: event.reason })
          break
        case 'error':
          push({ kind: 'error', text: event.message })
          break
        case 'finished':
          setPhase('finished')
          setPending(null)
          push({ kind: 'sys', text: `Finished (${event.reason}) · ${event.steps} steps` })
          break
      }
    })
  }, [push])

  const start = useCallback(async () => {
    const t = task.trim()
    if (!t) return
    setLines([])
    setTrace([])
    setCopied(false)
    idRef.current = 0
    setPhase('running')
    const res = await window.api.computerUseStart(t)
    if (!res.started) {
      setPhase('input')
      push({ kind: 'error', text: res.error || 'Could not start.' })
    }
  }, [task, push])

  const stop = useCallback(async () => {
    await window.api.computerUseStop()
  }, [])

  const copyTrace = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(trace.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // clipboard unavailable — user can still select the textarea manually
    }
  }, [trace])

  return {
    task,
    setTask,
    phase,
    setPhase,
    lines,
    setLines,
    hasPermission,
    pending,
    trace,
    showTrace,
    setShowTrace,
    copied,
    start,
    stop,
    copyTrace
  }
}
