import { useState } from 'react'

interface DataTabProps {
  loading: string | null
  agentCount: number
  onExport: () => void
  onImport: () => void
  onDeleteAll: () => void
}

// Trimmed-down version of the old DataTab. Export/import are no-ops for now
// — the buttons are hidden until we wire them up against the slim Task shape.
export function DataTab({ agentCount, onDeleteAll }: DataTabProps): React.JSX.Element {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const hasAgents = agentCount > 0

  return (
    <div className="settings-section settings-danger-section">
      <h3 className="settings-section-title danger">Danger Zone</h3>
      {!confirmDelete ? (
        <button
          className="settings-danger-btn"
          onClick={() => setConfirmDelete(true)}
          disabled={!hasAgents}
        >
          Delete All Tasks
        </button>
      ) : (
        <div className="settings-confirm-row">
          <span className="settings-confirm-text">Are you sure?</span>
          <button
            className="settings-danger-btn"
            onClick={() => {
              onDeleteAll()
              setConfirmDelete(false)
            }}
          >
            Yes, delete all
          </button>
          <button className="settings-action-btn" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
