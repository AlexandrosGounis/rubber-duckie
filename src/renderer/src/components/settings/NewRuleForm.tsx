import type { IntegrationInfo } from '../../../../shared/integrations'
import { WORKFLOW_STEPS } from '../../../../shared/task-compose'
import { BrandIcon } from '../../assets/icons/BrandIcons'
import { useNewRuleForm } from './useNewRuleForm'

export function NewRuleForm({
  connected,
  onCancel,
  onCreated
}: {
  connected: IntegrationInfo[]
  onCancel: () => void
  onCreated: () => void
}): React.JSX.Element {
  const form = useNewRuleForm(connected, onCreated)

  return (
    <div className="autopilot-form">
      <div className="settings-field">
        <label className="settings-label">Watch</label>
        <div className="issue-provider-tabs">
          {connected.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`issue-provider-tab${form.provider === i.id ? ' selected' : ''}`}
              onClick={() => form.setProvider(i.id)}
            >
              <BrandIcon id={i.id} size={13} />
              {i.name}
            </button>
          ))}
        </div>
      </div>

      <div className="settings-field">
        <label className="settings-label">Project / board / repo filter (optional)</label>
        <input
          className="settings-input"
          type="text"
          placeholder="e.g. webapp — leave empty for everything assigned to you"
          value={form.projectFilter}
          onChange={(e) => form.setProjectFilter(e.target.value)}
        />
      </div>

      <div className="settings-field">
        <label className="settings-label">Repository directory for the runs</label>
        <div className="settings-input-row">
          <input
            className="settings-input"
            type="text"
            placeholder="/Users/you/projects/foo"
            value={form.cwd}
            onChange={(e) => form.setCwd(e.target.value)}
          />
          <button className="settings-save-btn" onClick={form.handlePickFolder}>
            Browse…
          </button>
        </div>
      </div>

      <div className="settings-field">
        <label className="settings-label">Standing instructions (optional)</label>
        <input
          className="settings-input"
          type="text"
          placeholder="e.g. Always run the test suite before declaring DONE."
          value={form.instructions}
          onChange={(e) => form.setInstructions(e.target.value)}
        />
      </div>

      <div className="settings-field">
        <label className="settings-label">Workflow</label>
        <div className="workflow-chips-row">
          {WORKFLOW_STEPS.map((step) => (
            <button
              key={step.id}
              type="button"
              className={`workflow-chip${form.stepIds.includes(step.id) ? ' selected' : ''}`}
              title={step.instruction}
              onClick={() => form.toggleStep(step.id)}
            >
              {step.label}
            </button>
          ))}
        </div>
      </div>

      <div className="settings-field">
        <label className="settings-label">When a new item appears</label>
        <div className="issue-provider-tabs">
          <button
            type="button"
            className={`issue-provider-tab${form.timing === 'immediately' ? ' selected' : ''}`}
            onClick={() => form.setTiming('immediately')}
          >
            Run immediately
          </button>
          <button
            type="button"
            className={`issue-provider-tab${form.timing === 'next-morning' ? ' selected' : ''}`}
            onClick={() => form.setTiming('next-morning')}
          >
            Queue for next morning
          </button>
        </div>
      </div>

      <div className="settings-btn-row">
        <button className="settings-action-btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="settings-integration-btn connect"
          disabled={!form.cwd.trim() || form.saving}
          onClick={form.handleCreate}
        >
          {form.saving ? 'Creating…' : 'Create automation'}
        </button>
      </div>
    </div>
  )
}
