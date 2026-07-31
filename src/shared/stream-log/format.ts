/** "$0.18", "$1.20", "<$0.01" */
export function formatCost(usd: number | null | undefined): string {
  if (usd == null) return '—'
  if (usd > 0 && usd < 0.01) return '<$0.01'
  return '$' + usd.toFixed(2)
}

/** "2m 14s", "45s", "1h 3m" */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || ms < 0) return '—'
  const totalSec = Math.round(ms / 1000)
  if (totalSec < 60) return `${totalSec}s`
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (min < 60) return sec === 0 ? `${min}m` : `${min}m ${sec}s`
  const hr = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `${hr}h` : `${hr}h ${m}m`
}
