interface CreateHeaderProps {
  title: string
  onTitleChange: (title: string) => void
}

export function CreateHeader({ title, onTitleChange }: CreateHeaderProps): React.JSX.Element {
  return (
    <div className="detail-header">
      <input
        className="detail-agent-title create-title-input"
        type="text"
        placeholder="Task Title"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        autoFocus
      />
    </div>
  )
}
