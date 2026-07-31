import { motion } from 'framer-motion'
import { COMPUTER_MAX_ITERATIONS } from '../../../../shared/computer'
import { useComputerUseRun } from './useComputerUseRun'
import { TaskInput } from './TaskInput'
import { RunView } from './RunView'
import './computer-use.css'

interface Props {
  onClose: () => void
}

export function ComputerUseOverlay({ onClose }: Props): React.JSX.Element {
  const {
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
  } = useComputerUseRun()

  return (
    <motion.div
      className="detail-overlay"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="cu-card"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: -24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -24, scale: 0.98 }}
        transition={{ duration: 0.32, ease: [0.34, 1.2, 0.64, 1] }}
      >
        <div className="cu-header">
          <div className="cu-title">
            <span className="cu-orb" />
            Take control
            <span className="cu-badge">experimental</span>
          </div>
          <button className="cu-x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <p className="cu-sub">
          Describe a task in plain language. Claude reads the screen, then drives your mouse and
          keyboard — up to {COMPUTER_MAX_ITERATIONS} steps. Watch for the purple cursor.
        </p>

        {hasPermission === false && (
          <div className="cu-warn">
            Accessibility permission is required. Open{' '}
            <b>System Settings → Privacy &amp; Security → Accessibility</b> and enable this app,
            then start a task.
          </div>
        )}

        {phase === 'input' ? (
          <TaskInput task={task} onTaskChange={setTask} onStart={start} />
        ) : (
          <RunView
            phase={phase}
            lines={lines}
            pending={pending}
            trace={trace}
            showTrace={showTrace}
            onToggleTrace={() => setShowTrace((v) => !v)}
            copied={copied}
            onCopyTrace={copyTrace}
            onStop={stop}
            onNewTask={() => {
              setPhase('input')
              setLines([])
            }}
          />
        )}
      </motion.div>
    </motion.div>
  )
}
