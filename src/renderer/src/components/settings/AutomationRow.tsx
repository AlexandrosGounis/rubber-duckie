import type { AutomationRule } from '../../../../shared/automations'
import { WORKFLOW_STEPS } from '../../../../shared/task-compose'
import { BrandIcon } from '../../assets/icons/BrandIcons'

function formatChecked(ts: number | null): string {
  if (ts == null) return 'never'
  const mins = Math.round((Date.now() - ts) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  return `${Math.round(mins / 60)}h ago`
}

export function AutomationRow({
  rule,
  onToggle,
  onDelete
}: {
  rule: AutomationRule
  onToggle: () => void
  onDelete: () => void
}): React.JSX.Element {
  const stepLabels = WORKFLOW_STEPS.filter((s) => rule.workflowStepIds.includes(s.id)).map(
    (s) => s.label
  )
  return (
    <div className="settings-integration-row autopilot-row">
      <div className="settings-integration-icons">
        <BrandIcon id={rule.provider} size={26} />
      </div>
      <div className="settings-integration-info">
        <div className="settings-integration-name">
          {rule.projectFilter ? `“${rule.projectFilter}”` : 'Everything assigned to me'}
          {!rule.enabled && <span className="settings-badge">Paused</span>}
        </div>
        <div className="settings-integration-desc">
          {rule.timing === 'immediately' ? 'Runs immediately' : 'Runs next morning'} ·{' '}
          {rule.cwd.split('/').slice(-2).join('/') || 'no directory'}
          {stepLabels.length > 0 ? ` · ${stepLabels.join(', ')}` : ''} · checked{' '}
          {formatChecked(rule.lastCheckedAt)} · {rule.spawnedCount} spawned
        </div>
      </div>
      <label className="settings-toggle" title={rule.enabled ? 'Pause' : 'Resume'}>
        <input type="checkbox" checked={rule.enabled} onChange={onToggle} />
        <span className="settings-toggle-slider" />
      </label>
      <button className="settings-integration-btn disconnect" onClick={onDelete}>
        Delete
      </button>
    </div>
  )
}
