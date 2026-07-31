import { useClockStore } from '../../stores/clock'

export function NowMarker(): React.JSX.Element {
  const time = useClockStore((s) => s.time)

  return (
    <div className="feed-now-marker">
      <div className="feed-now-line-before" />
      <span className="feed-now-text">Now, {time}</span>
      <div className="feed-now-line-after" />
    </div>
  )
}
