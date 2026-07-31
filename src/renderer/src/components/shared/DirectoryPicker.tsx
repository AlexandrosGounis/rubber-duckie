import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutsideClick } from '../../hooks/useOutsideClick'
import './directory-picker.css'

interface DirectoryPickerProps {
  value: string
  onChange: (cwd: string) => void
}

interface PathParts {
  root: string
  rest: string
}

const DEBOUNCE_MS = 180

function splitPath(value: string, home: string): PathParts {
  if (home && value === home) return { root: `${home}/`, rest: '' }
  if (home && value.startsWith(`${home}/`)) {
    return { root: `${home}/`, rest: value.slice(home.length + 1) }
  }
  if (value.startsWith('/')) return { root: '/', rest: value.slice(1) }
  return { root: home ? `${home}/` : '/', rest: value }
}

export function DirectoryPicker({ value, onChange }: DirectoryPickerProps): React.JSX.Element {
  const [home, setHome] = useState('')
  const [exists, setExists] = useState(true)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const closeSuggestions = useCallback(() => setSuggestionsOpen(false), [])
  useOutsideClick(containerRef, closeSuggestions, suggestionsOpen)

  useEffect(() => {
    window.api.getConfig().then((cfg) => setHome(cfg.homeDir ?? ''))
  }, [])

  const { root, rest } = useMemo(() => splitPath(value, home), [value, home])

  const refresh = useCallback((path: string, showSuggestions: boolean) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      const info = await window.api.dirInfo({ path })
      setExists(info.exists)
      setSuggestions(info.suggestions)
      setHighlighted(0)
      if (showSuggestions) setSuggestionsOpen(info.suggestions.length > 0)
    }, DEBOUNCE_MS)
  }, [])

  useEffect(() => {
    if (!value) return
    refresh(value, false)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [value, refresh])

  const handleInput = (text: string): void => {
    const next = root + text
    onChange(next)
    refresh(next, true)
  }

  const applySuggestion = (absolute: string): void => {
    onChange(absolute)
    setSuggestionsOpen(false)
    refresh(absolute, false)
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (!suggestionsOpen || suggestions.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlighted((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlighted((i) => (i - 1 + suggestions.length) % suggestions.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      applySuggestion(suggestions[highlighted])
    } else if (e.key === 'Escape') {
      setSuggestionsOpen(false)
    }
  }

  const handleBrowse = async (): Promise<void> => {
    const result = await window.api.pickFolder()
    if (!result.canceled && result.path) {
      onChange(result.path)
      refresh(result.path, false)
    }
  }

  const isNewFolder = rest.length > 0 && !exists

  return (
    <div className="dir-picker" ref={containerRef}>
      <span className="dir-picker-root" title={root}>
        {root}
      </span>
      <div className={`dir-picker-shell${isNewFolder ? ' is-new' : ''}`}>
        <input
          ref={inputRef}
          className="dir-picker-input"
          type="text"
          value={rest}
          spellCheck={false}
          placeholder="folder"
          onChange={(e) => handleInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => suggestions.length > 0 && setSuggestionsOpen(true)}
        />
        {isNewFolder && <span className="dir-picker-badge">new folder</span>}
        {suggestionsOpen && suggestions.length > 0 && (
          <ul className="dir-picker-suggestions" role="listbox">
            {suggestions.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === highlighted}
                  className={`dir-picker-suggestion${i === highlighted ? ' active' : ''}`}
                  onMouseEnter={() => setHighlighted(i)}
                  onClick={() => applySuggestion(s)}
                >
                  {splitPath(s, home).rest || s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button className="cwd-pick-btn" type="button" onClick={handleBrowse}>
        Browse…
      </button>
    </div>
  )
}
