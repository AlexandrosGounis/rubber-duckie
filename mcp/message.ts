// Guidance for the person at the screen, not an action: nothing is clicked
// and no state is captured, so it costs one pipe write.
import type { Rect } from './native'
import { hidePointer, showPointer, type Shape } from './pointer'

const POINT_MS = 120_000
const CAPTION_MS = 120_000
const MAX_MS = 600_000

const fits = (s: string, max: number): string =>
  s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`

export function showMessage(rect: Rect | null, text = '', shape?: Shape): string | null {
  const [, seconds, words] = /^(?:(\d+)s\b\s*)?([\s\S]*)$/.exec(text) ?? ['', '', text]
  if (!rect && !words) {
    hidePointer()
    return null
  }
  const ms = seconds ? Number(seconds) * 1000 : rect ? POINT_MS : CAPTION_MS
  const shown = showPointer(
    rect,
    fits(words, rect ? 120 : 200) || undefined,
    Math.min(MAX_MS, Math.max(1000, ms)),
    shape
  )
  return shown ? null : 'pointer overlay unavailable'
}
