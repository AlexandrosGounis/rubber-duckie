import './event-icon.css'

interface EventIconProps {
  size?: number
}

// Single icon for all tasks — Rubber Duckie. Service-type icons went away
// with the skill system.
export function EventIcon({ size = 32 }: EventIconProps): React.JSX.Element {
  const fontSize = size * 0.7
  return (
    <div
      className="event-icon"
      style={{
        width: size,
        height: size,
        fontSize,
        background: '#FFF8E1',
        lineHeight: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
      aria-hidden="true"
    >
      🐤
    </div>
  )
}
