import { useRef, useState, useCallback } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CLAUDE_MODELS, EFFORT_LEVELS, formatModelEffort } from '../../../../shared/models'
import { useOutsideClick } from '../../hooks/useOutsideClick'
import './model-effort-picker.css'

interface ModelEffortPickerProps {
  model: string | null
  effort: string | null
  onChange: (next: { model: string | null; effort: string | null }) => void
}

export function ModelEffortPicker({
  model,
  effort,
  onChange
}: ModelEffortPickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useOutsideClick(anchorRef, close, open)

  return (
    <div className="model-picker-anchor" ref={anchorRef}>
      <button
        type="button"
        className="model-picker-trigger"
        onClick={() => setOpen((v) => !v)}
        title="Model and effort passed to Claude for this task"
      >
        <span>{formatModelEffort(model, effort)}</span>
        <span className="model-picker-caret">{open ? '▴' : '▾'}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="model-picker-popover"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.34, 1.2, 0.64, 1] }}
          >
            <OptionGroup
              title="Model"
              options={[{ value: null, label: 'Default' }, ...CLAUDE_MODELS]}
              selected={model}
              onSelect={(value) => onChange({ model: value, effort })}
            />
            <OptionGroup
              title="Effort"
              options={[{ value: null, label: 'Default' }, ...EFFORT_LEVELS]}
              selected={effort}
              onSelect={(value) => onChange({ model, effort: value })}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

interface OptionGroupProps {
  title: string
  options: Array<{ value: string | null; label: string }>
  selected: string | null
  onSelect: (value: string | null) => void
}

function OptionGroup({ title, options, selected, onSelect }: OptionGroupProps): React.JSX.Element {
  return (
    <div className="model-picker-group">
      <span className="model-picker-group-title">{title}</span>
      {options.map((opt) => (
        <button
          key={opt.value ?? 'default'}
          type="button"
          className={`model-picker-option${selected === opt.value ? ' selected' : ''}`}
          onClick={() => onSelect(opt.value)}
        >
          <span>{opt.label}</span>
          {selected === opt.value && <span className="model-picker-check">✓</span>}
        </button>
      ))}
    </div>
  )
}
