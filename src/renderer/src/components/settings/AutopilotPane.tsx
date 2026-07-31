import { useState, useEffect, useCallback, useMemo } from 'react'
import type { AutomationRule } from '../../../../shared/automations'
import type { IntegrationInfo } from '../../../../shared/integrations'
import { AutomationRow } from './AutomationRow'
import { NewRuleForm } from './NewRuleForm'
import '../agent-create/agent-create.css'

/** Autopilot tab: rules binding a connected planner (+ optional project filter)
 * to a repo directory, instructions, workflow steps and a run time. */
export function AutopilotPane(): React.JSX.Element {
  const [rules, setRules] = useState<AutomationRule[] | null>(null)
  const [integrations, setIntegrations] = useState<IntegrationInfo[]>([])
  const [creating, setCreating] = useState(false)

  const refresh = useCallback(async () => {
    const [ruleList, integrationList] = await Promise.all([
      window.api.listAutomations(),
      window.api.listIntegrations()
    ])
    setRules(ruleList)
    setIntegrations(integrationList)
  }, [])

  useEffect(() => {
    refresh()
    return window.api.onAutomationsUpdated(setRules)
  }, [refresh])

  const connected = useMemo(() => integrations.filter((i) => i.connected), [integrations])

  const handleToggle = async (rule: AutomationRule): Promise<void> => {
    await window.api.updateAutomation(rule.id, { enabled: !rule.enabled })
    refresh()
  }

  const handleDelete = async (rule: AutomationRule): Promise<void> => {
    await window.api.deleteAutomation(rule.id)
    refresh()
  }

  return (
    <div className="settings-section">
      <h3 className="settings-section-title">Autopilot</h3>
      <p className="settings-integrations-blurb">
        Watch a connected tool and automatically queue a Claude run for every new issue assigned to
        you. Existing items are baselined on the first check — only genuinely new work triggers a
        run.
      </p>

      {rules === null ? (
        <div className="settings-cli-detail">Loading…</div>
      ) : rules.length === 0 && !creating ? (
        <div className="autopilot-empty">No rules yet — your backlog still runs on you.</div>
      ) : (
        rules.map((rule) => (
          <AutomationRow
            key={rule.id}
            rule={rule}
            onToggle={() => handleToggle(rule)}
            onDelete={() => handleDelete(rule)}
          />
        ))
      )}

      {creating ? (
        <NewRuleForm
          connected={connected}
          onCancel={() => setCreating(false)}
          onCreated={() => {
            setCreating(false)
            refresh()
          }}
        />
      ) : (
        <div className="settings-btn-row">
          <button
            className="settings-action-btn"
            onClick={() => setCreating(true)}
            disabled={connected.length === 0}
            title={connected.length === 0 ? 'Connect a tool in Integrations first' : undefined}
          >
            + New automation
          </button>
        </div>
      )}
    </div>
  )
}
