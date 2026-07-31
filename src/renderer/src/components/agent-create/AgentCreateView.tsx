import { useState, useEffect, useCallback } from 'react'
import { CreateHeader } from './CreateHeader'
import { CreateActions } from './CreateActions'
import { StepCaret } from '../agent-detail/StepCaret'
import { IssuePicker } from './IssuePicker'
import { ScheduleEditor } from '../schedule/ScheduleEditor'
import { DEFAULT_SCHEDULE, computeScheduledTime } from '../schedule/schedule-utils'
import type { ScheduleData } from '../schedule/schedule-utils'
import type { ExternalTask } from '../../../../shared/integrations'
import { WORKFLOW_STEPS, composeTaskPrompt } from '../../../../shared/task-compose'
import { XIcon } from '../../assets/icons/AppIcons'
import { GlassDiv } from '../ui/GlassDiv'
import '../agent-detail/agent-detail.css'
import '../schedule/schedule.css'
import './agent-create.css'

export interface CreateTaskPayload {
  title: string
  prompt: string
  cwd: string
  scheduledTime: number
  scheduleDays: number[]
  oneShot: boolean
}

interface AgentCreateViewProps {
  onClose: () => void
  onCreate: (data: CreateTaskPayload) => void
  onOpenSettings?: () => void
  initialTitle?: string
  initialPrompt?: string
  initialCwd?: string
}

export function AgentCreateView({
  onClose,
  onCreate,
  onOpenSettings,
  initialTitle,
  initialPrompt,
  initialCwd
}: AgentCreateViewProps): React.JSX.Element {
  const [title, setTitle] = useState(initialTitle ?? '')
  const [prompt, setPrompt] = useState(initialPrompt ?? '')
  const [cwd, setCwd] = useState(initialCwd ?? '')
  const [schedule, setSchedule] = useState<ScheduleData>({ ...DEFAULT_SCHEDULE })
  const [linkedTask, setLinkedTask] = useState<ExternalTask | null>(null)
  const [workflowIds, setWorkflowIds] = useState<string[]>([])

  const [issueOpen, setIssueOpen] = useState(true)
  const [whatOpen, setWhatOpen] = useState(true)
  const [whereOpen, setWhereOpen] = useState(true)
  const [whenOpen, setWhenOpen] = useState(true)

  // Seed cwd from saved default on mount.
  useEffect(() => {
    window.api
      .getConfig()
      .then((cfg) => {
        if (cfg.defaultCwd && !cwd) setCwd(cfg.defaultCwd)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handlePickFolder = useCallback(async () => {
    const result = await window.api.pickFolder()
    if (!result.canceled && result.path) setCwd(result.path)
  }, [])

  const handlePickTask = useCallback(
    (task: ExternalTask | null) => {
      setLinkedTask(task)
      // Adopt the issue title unless the user already typed their own.
      if (task && !title.trim()) setTitle(task.title)
    },
    [title]
  )

  const toggleWorkflow = useCallback((id: string) => {
    setWorkflowIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }, [])

  const handleCreate = useCallback(() => {
    const scheduledTime = computeScheduledTime(schedule)
    onCreate({
      title: title.trim() || linkedTask?.title || 'Untitled Task',
      prompt: composeTaskPrompt({ task: linkedTask, instructions: prompt, stepIds: workflowIds }),
      cwd: cwd.trim(),
      scheduledTime,
      scheduleDays: schedule.mode === 'once' ? [] : schedule.days,
      oneShot: schedule.mode === 'once'
    })
  }, [title, prompt, cwd, schedule, linkedTask, workflowIds, onCreate])

  const canCreate = prompt.trim().length > 0 || linkedTask !== null

  return (
    <div className="agent-detail">
      <GlassDiv className="agent-detail-close" role="button" tabIndex={0} onClick={onClose}>
        <XIcon size={18} />
      </GlassDiv>
      <div className="agent-detail-content">
        <CreateHeader title={title} onTitleChange={setTitle} />

        <section className="detail-step">
          <button
            type="button"
            className="detail-step-toggle"
            onClick={() => setIssueOpen((v) => !v)}
            aria-expanded={issueOpen}
          >
            <h2 className="detail-step-title">
              1. Start from an issue <span className="detail-step-optional">optional</span>
            </h2>
            <StepCaret open={issueOpen} />
          </button>
          <div className={`detail-step-collapse${issueOpen ? ' open' : ''}`}>
            <div className="detail-step-body">
              <IssuePicker
                linked={linkedTask}
                onPick={handlePickTask}
                onOpenSettings={onOpenSettings}
              />
            </div>
          </div>
        </section>

        <section className="detail-step">
          <button
            type="button"
            className="detail-step-toggle"
            onClick={() => setWhatOpen((v) => !v)}
            aria-expanded={whatOpen}
          >
            <h2 className="detail-step-title">2. Prompt</h2>
            <StepCaret open={whatOpen} />
          </button>
          <div className={`detail-step-collapse${whatOpen ? ' open' : ''}`}>
            <div className="detail-step-body">
              <textarea
                className="task-prompt-textarea"
                placeholder={
                  linkedTask
                    ? 'Anything to add? Constraints, hints, where to look… (the issue context is included automatically)'
                    : 'The literal prompt to send to `claude -p`. e.g. "Run all tests and report any failures."'
                }
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />

              <div className="workflow-chips">
                <span className="workflow-chips-label">Automate the workflow</span>
                <div className="workflow-chips-row">
                  {WORKFLOW_STEPS.map((step) => (
                    <button
                      key={step.id}
                      type="button"
                      className={`workflow-chip${workflowIds.includes(step.id) ? ' selected' : ''}`}
                      title={step.instruction}
                      onClick={() => toggleWorkflow(step.id)}
                    >
                      {step.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="detail-step">
          <button
            type="button"
            className="detail-step-toggle"
            onClick={() => setWhereOpen((v) => !v)}
            aria-expanded={whereOpen}
          >
            <h2 className="detail-step-title">3. Working directory</h2>
            <StepCaret open={whereOpen} />
          </button>
          <div className={`detail-step-collapse${whereOpen ? ' open' : ''}`}>
            <div className="detail-step-body">
              <div className="cwd-row">
                <input
                  className="cwd-input"
                  type="text"
                  placeholder="/Users/you/projects/foo"
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                />
                <button className="cwd-pick-btn" type="button" onClick={handlePickFolder}>
                  Browse…
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="detail-step">
          <button
            type="button"
            className="detail-step-toggle"
            onClick={() => setWhenOpen((v) => !v)}
            aria-expanded={whenOpen}
          >
            <h2 className="detail-step-title">4. When</h2>
            <StepCaret open={whenOpen} />
          </button>
          <div className={`detail-step-collapse${whenOpen ? ' open' : ''}`}>
            <div className="detail-step-body">
              <ScheduleEditor value={schedule} onChange={setSchedule} />
            </div>
          </div>
        </section>

        <CreateActions onCreate={canCreate ? handleCreate : () => {}} />
      </div>
    </div>
  )
}
