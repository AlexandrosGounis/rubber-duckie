export function FollowupChips({
  followups,
  canContinue,
  onPick
}: {
  followups: string[]
  canContinue: boolean
  onPick: (followup: string) => void
}): React.JSX.Element {
  return (
    <div className="report-followups">
      <span className="report-followups-label">Try next</span>
      <div className="report-followups-chips">
        {followups.slice(0, 3).map((f) => (
          <button
            key={f}
            type="button"
            className="report-followup-chip"
            onClick={() => onPick(f)}
            disabled={!canContinue}
            title={canContinue ? 'Continue this session with this follow-up' : f}
          >
            <span className="report-followup-arrow">↳</span> {f}
          </button>
        ))}
      </div>
    </div>
  )
}
