import { useState, useEffect, useCallback } from 'react'
import type { IntegrationId, IntegrationInfo } from '../../../../shared/integrations'
import { BrandIcon } from '../../assets/icons/BrandIcons'

interface DeviceCode {
  id: IntegrationId
  userCode: string
  verificationUri: string
}

/**
 * Integrations tab. Each provider connects with the mechanic its platform
 * supports for desktop apps:
 *  - Asana / Trello → browser OAuth round-trip on a loopback port
 *  - GitHub        → device flow (short code shown inline, typed on github.com)
 *  - Jira          → API-token credentials form, validated before storing
 */
export function IntegrationsPane(): React.JSX.Element {
  const [integrations, setIntegrations] = useState<IntegrationInfo[] | null>(null)
  const [busyId, setBusyId] = useState<IntegrationId | null>(null)
  const [formId, setFormId] = useState<IntegrationId | null>(null)
  const [deviceCode, setDeviceCode] = useState<DeviceCode | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setIntegrations(await window.api.listIntegrations())
  }, [])

  useEffect(() => {
    refresh()
    const offUpdated = window.api.onIntegrationsUpdated(setIntegrations)
    const offDevice = window.api.onIntegrationDeviceCode((info) => setDeviceCode(info))
    return () => {
      offUpdated()
      offDevice()
    }
  }, [refresh])

  const handleConnect = async (
    id: IntegrationId,
    params?: Record<string, string>
  ): Promise<void> => {
    setError(null)
    setBusyId(id)
    try {
      const result = await window.api.connectIntegration(id, params)
      if (!result.success) setError(result.error ?? 'Connection failed.')
      else setFormId(null)
    } finally {
      setBusyId(null)
      setDeviceCode(null)
      refresh()
    }
  }

  const handleDisconnect = async (id: IntegrationId): Promise<void> => {
    setError(null)
    await window.api.disconnectIntegration(id)
    refresh()
  }

  return (
    <div className="settings-section">
      <h3 className="settings-section-title">Task planners</h3>
      <p className="settings-integrations-blurb">
        Connect your planning tools to pick issues straight into new tasks — Claude gets the full
        context: title, description and a link back to the issue.
      </p>
      {error && <div className="settings-inline-error">{error}</div>}
      {integrations === null ? (
        <div className="settings-cli-detail">Loading…</div>
      ) : (
        integrations.map((integration) => (
          <IntegrationRow
            key={integration.id}
            integration={integration}
            busy={busyId === integration.id}
            formOpen={formId === integration.id}
            deviceCode={deviceCode?.id === integration.id ? deviceCode : null}
            onConnect={(params) => handleConnect(integration.id, params)}
            onOpenForm={() => {
              setError(null)
              setFormId(formId === integration.id ? null : integration.id)
            }}
            onDisconnect={() => handleDisconnect(integration.id)}
          />
        ))
      )}
    </div>
  )
}

function IntegrationRow({
  integration,
  busy,
  formOpen,
  deviceCode,
  onConnect,
  onOpenForm,
  onDisconnect
}: {
  integration: IntegrationInfo
  busy: boolean
  formOpen: boolean
  deviceCode: DeviceCode | null
  onConnect: (params?: Record<string, string>) => void
  onOpenForm: () => void
  onDisconnect: () => void
}): React.JSX.Element {
  const { name, description, available, connected, account, connectKind } = integration

  const connectButton = connected ? (
    <button className="settings-integration-btn disconnect" onClick={onDisconnect}>
      Disconnect
    </button>
  ) : !available ? (
    <span className="settings-badge">Soon</span>
  ) : connectKind === 'credentials' ? (
    <button className="settings-integration-btn connect" onClick={onOpenForm} disabled={busy}>
      {busy ? 'Checking…' : formOpen ? 'Cancel' : 'Connect'}
    </button>
  ) : (
    <button
      className="settings-integration-btn connect"
      onClick={() => onConnect()}
      disabled={busy}
    >
      {busy
        ? connectKind === 'device'
          ? 'Waiting for GitHub…'
          : 'Waiting for browser…'
        : 'Connect'}
    </button>
  )

  return (
    <>
      <div className="settings-integration-row">
        <div className="settings-integration-icons">
          <BrandIcon id={integration.id} size={26} />
        </div>
        <div className="settings-integration-info">
          <div className="settings-integration-name">
            {name}
            {connected && <span className="settings-status-dot" />}
          </div>
          <div className="settings-integration-desc">
            {connected
              ? `Connected${account?.email ? ` as ${account.email}` : account?.name ? ` as ${account.name}` : ''}`
              : description}
          </div>
        </div>
        {connectButton}
      </div>

      {deviceCode && (
        <div className="settings-device-code">
          Enter <code className="settings-device-code-value">{deviceCode.userCode}</code> at{' '}
          {deviceCode.verificationUri.replace(/^https?:\/\//, '')} — the browser is already open.
        </div>
      )}

      {formOpen && !connected && integration.credentialFields && (
        <CredentialsForm fields={integration.credentialFields} busy={busy} onSubmit={onConnect} />
      )}
    </>
  )
}

function CredentialsForm({
  fields,
  busy,
  onSubmit
}: {
  fields: NonNullable<IntegrationInfo['credentialFields']>
  busy: boolean
  onSubmit: (values: Record<string, string>) => void
}): React.JSX.Element {
  const [values, setValues] = useState<Record<string, string>>({})
  const complete = fields.every((f) => (values[f.key] ?? '').trim().length > 0)

  return (
    <div className="settings-credentials-form">
      {fields.map((field) => (
        <div key={field.key} className="settings-field">
          <label className="settings-label">{field.label}</label>
          <input
            className="settings-input"
            type={field.secret ? 'password' : 'text'}
            placeholder={field.placeholder}
            value={values[field.key] ?? ''}
            onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
          />
        </div>
      ))}
      <div className="settings-btn-row">
        <button
          className="settings-integration-btn connect"
          disabled={!complete || busy}
          onClick={() => onSubmit(values)}
        >
          {busy ? 'Checking…' : 'Save & connect'}
        </button>
      </div>
    </div>
  )
}
