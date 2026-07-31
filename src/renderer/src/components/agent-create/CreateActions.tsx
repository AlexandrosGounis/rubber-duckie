interface CreateActionsProps {
  onCreate: () => void
}

export function CreateActions({ onCreate }: CreateActionsProps): React.JSX.Element {
  return (
    <div className="detail-actions">
      <div />
      <button className="detail-action-btn action-create" onClick={onCreate}>
        <span>Create Task</span>
      </button>
    </div>
  )
}
