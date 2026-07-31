import { useEffect } from 'react'

export interface KeyBinding {
  key: string
  meta?: boolean
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  handler: () => void
  /** Skip when focus is in an input or textarea. Default: true */
  ignoreInputs?: boolean
}

export function useKeyboard(bindings: KeyBinding[]): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      for (const b of bindings) {
        if (e.key !== b.key) continue
        if (b.meta && !e.metaKey) continue
        if (b.ctrl && !e.ctrlKey) continue
        if (b.shift && !e.shiftKey) continue
        if (b.alt && !e.altKey) continue
        // Reject unwanted modifiers: if the binding doesn't request a modifier
        // but the user is holding one, skip (avoids Cmd+, triggering a plain , binding).
        if (!b.meta && e.metaKey) continue
        if (!b.ctrl && e.ctrlKey) continue
        if (b.ignoreInputs !== false) {
          const tag = (e.target as HTMLElement).tagName
          if (tag === 'INPUT' || tag === 'TEXTAREA') continue
        }
        e.preventDefault()
        b.handler()
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bindings])
}
