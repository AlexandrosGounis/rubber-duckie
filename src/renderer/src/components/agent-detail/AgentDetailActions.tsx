import type { MonitoringAgent } from '../../../../shared/agent-types'
import type { ScheduleData } from '../schedule/schedule-utils'
import { SchedulePopover } from '../schedule/SchedulePopover'
import { formatSchedulePreview } from '../../../../shared/schedule'
import { DeleteIcon, ThunderIcon, RescheduleIcon, ChatIcon } from '../../assets/icons/AppIcons'

interface AgentDetailActionsProps {
  agent: MonitoringAgent | null
  onDelete?: () => void
  schedule: ScheduleData
  onScheduleChange: (schedule: ScheduleData) => void
  scheduleOpen: boolean
  setScheduleOpen: (update: boolean | ((open: boolean) => boolean)) => void
  scheduling: boolean
  canSubmit: boolean
  openChatMode: boolean
  starting: boolean
  onConfirmSchedule: () => void
  onPrimary: () => void
}

export function AgentDetailActions({
  agent,
  onDelete,
  schedule,
  onScheduleChange,
  scheduleOpen,
  setScheduleOpen,
  scheduling,
  canSubmit,
  openChatMode,
  starting,
  onConfirmSchedule,
  onPrimary
}: AgentDetailActionsProps): React.JSX.Element {
  return (
    <div className="detail-actions">
      {agent && onDelete ? (
        <button
          className="detail-action-btn action-delete"
          type="button"
          onClick={onDelete}
          title="Delete this task"
        >
          <DeleteIcon size={14} />
          <span>Delete</span>
        </button>
      ) : (
        <div />
      )}

      <div className="detail-actions-right">
        <SchedulePopover
          open={scheduleOpen}
          value={schedule}
          onChange={onScheduleChange}
          onConfirm={onConfirmSchedule}
          onCancel={() => setScheduleOpen(false)}
          confirming={scheduling}
          confirmDisabled={!canSubmit}
        >
          <button
            className="detail-action-btn action-schedule"
            type="button"
            onClick={() => setScheduleOpen((v) => !v)}
            title={
              agent && agent.scheduledTime && agent.finalTimestamp === null
                ? formatSchedulePreview(schedule)
                : 'Pick a time to run this task'
            }
          >
            <RescheduleIcon size={14} />
            <span>Schedule</span>
          </button>
        </SchedulePopover>

        <button
          className="detail-action-btn action-run"
          type="button"
          onClick={onPrimary}
          disabled={starting || (!openChatMode && !canSubmit)}
        >
          {openChatMode ? (
            <ChatIcon size={14} color="#1a1a1a" />
          ) : (
            <ThunderIcon size={14} color="#1a1a1a" />
          )}
          <span>{openChatMode ? 'Open chat' : starting ? 'Starting…' : 'Run now'}</span>
        </button>
      </div>
    </div>
  )
}
