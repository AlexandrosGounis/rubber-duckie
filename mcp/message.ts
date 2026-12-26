// Guidance for the person at the screen, not an action: nothing is clicked
// and no state is captured, so it costs one pipe write.
import { hidePointer, showPointer, type Rect, type Shape } from './pointer'

const POINT_MS = 120_000
const CAPTION_MS = 120_000
const MAX_MS = 600_000

const fits = (s: string, max: number): string =>
  s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`

/** `text` may start with how long to stay up, e.g. "120s Type your password". */
export function showMessage(rect: Rect | null, text = '', shape?: Shape): string | null {
  const [, seconds, words] = /^(?:(\d+)s\b\s*)?([\s\S]*)$/.exec(text)!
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
