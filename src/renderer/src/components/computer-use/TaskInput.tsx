const SUGGESTIONS = [
  {
    label: 'Open apple.com in Safari',
    prompt: 'Open Safari, focus the address bar, type apple.com and load the website.'
  },
  {
    label: 'Toggle Bluetooth',
    prompt: 'Find the Bluetooth icon in the menu bar and toggle Bluetooth on or off.'
  },
  {
    label: 'New folder on Desktop',
    prompt: 'Right-click on an empty area of the Desktop and create a new folder.'
  },
  {
    label: 'Find a flight (asks you)',
    prompt:
      'Open Google Flights in the browser, search round-trip flights from London to Tokyo next month, then ask me which option to choose before booking.'
  }
]

interface TaskInputProps {
  task: string
  onTaskChange: (task: string) => void
  onStart: () => void
}

export function TaskInput({ task, onTaskChange, onStart }: TaskInputProps): React.JSX.Element {
  return (
    <>
      <textarea
        className="cu-input"
        placeholder="e.g. Open Safari and go to apple.com"
        value={task}
        onChange={(e) => onTaskChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onStart()
        }}
        autoFocus
        rows={3}
      />
      <div className="cu-chips">
        {SUGGESTIONS.map((s) => (
          <button key={s.label} className="cu-chip" onClick={() => onTaskChange(s.prompt)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="cu-actions">
        <button className="cu-go" onClick={onStart} disabled={!task.trim()}>
          Give Claude control →
        </button>
      </div>
    </>
  )
}
