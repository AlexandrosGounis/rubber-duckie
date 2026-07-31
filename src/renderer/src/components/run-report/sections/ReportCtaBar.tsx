export function ReportCtaBar({
  agentId,
  scheduledFor,
  cwd
}: {
  agentId: string
  scheduledFor: number
  cwd: string
}): React.JSX.Element {
  const handleOpenFolder = (): void => {
    if (cwd) window.api.openUrl(`file://${cwd}`)
  }

  const handleOpenLog = (): void => {
    window.api.openRunLog({ agentId, scheduledFor })
  }

  return (
    <div className="report-cta-bar">
      <div />
      <div className="report-cta-bar-right">
        <button type="button" className="report-cta-btn" onClick={handleOpenLog}>
          Open log file
        </button>
        <button
          type="button"
          className="report-cta-btn"
          onClick={handleOpenFolder}
          disabled={!cwd}
          title={cwd || 'No working directory set'}
        >
          <FolderIcon /> Open folder
        </button>
      </div>
    </div>
  )
}

function FolderIcon(): React.JSX.Element {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}
