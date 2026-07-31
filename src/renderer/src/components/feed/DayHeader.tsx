interface DayHeaderProps {
  label: string
  isToday: boolean
}

export function DayHeader({ label, isToday }: DayHeaderProps): React.JSX.Element {
  return (
    <div className={`feed-day-header ${isToday ? 'today' : ''}`}>
      <span className="feed-day-label">{label}</span>
      <div className="feed-day-line" />
    </div>
  )
}
