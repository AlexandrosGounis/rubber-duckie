import { useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ScheduleEditor } from './ScheduleEditor'
import type { ScheduleData } from './schedule-utils'
import { useOutsideClick } from '../../hooks/useOutsideClick'

interface SchedulePopoverProps {
  open: boolean
  value: ScheduleData
  onChange: (s: ScheduleData) => void
  onConfirm: () => void
  onCancel: () => void
  confirming?: boolean
  /** Blocks Confirm while the surrounding form is incomplete (e.g. empty prompt). */
  confirmDisabled?: boolean
  /** The trigger button, rendered inside the anchor so outside-click logic covers it. */
  children: React.ReactNode
}

/**
 * Anchored popover wrapping the ScheduleEditor with an explicit
 * Cancel / Confirm step. Renders above its trigger; clicking anywhere
 * outside the anchor (trigger + popover) cancels.
 */
export function SchedulePopover({
  open,
  value,
  onChange,
  onConfirm,
  onCancel,
  confirming,
  confirmDisabled,
  children
}: SchedulePopoverProps): React.JSX.Element {
  const anchorRef = useRef<HTMLDivElement>(null)
  useOutsideClick(anchorRef, onCancel, open)

  return (
    <div className="schedule-popover-anchor" ref={anchorRef}>
      {children}
      <AnimatePresence>
        {open && (
          <motion.div
            className="schedule-popover"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.34, 1.2, 0.64, 1] }}
          >
            <ScheduleEditor value={value} onChange={onChange} />
            <div className="schedule-popover-actions">
              <button type="button" className="detail-action-btn action-cancel" onClick={onCancel}>
                Cancel
              </button>
              <button
                type="button"
                className="detail-action-btn action-save"
                onClick={onConfirm}
                disabled={confirming || confirmDisabled}
                title={confirmDisabled ? 'Write a prompt first' : undefined}
              >
                {confirming ? 'Scheduling…' : 'Confirm'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
