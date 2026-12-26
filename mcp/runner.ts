// Runs steps one at a time, so they can come from a finished script or from a
// model that is still writing.
import { userTookOver } from './actions'
import { focusIs, isDirty, runStep, settleBefore } from './execute'
import { lastSnapshot } from './feed'
import { mac } from './native'
import type { Pending } from './settle'
import { isMessage, type Step } from './steps'

export const TERMINAL = /^(iterm2?|terminal|warp|ghostty|kitty|alacritty|wezterm|hyper|tabby)$/i

// The window the agent is being run from. Typing there would answer its own
// chat, and a click could approve its own request.
export const ASSISTANT = /^(chatgpt|codex|claude|skydive)$/i

// The app the agent itself opened or clicked in. Reading the screen never
// changes it: if the user switches apps, the agent sees the new one but must
// not type there. A url once ended up in the user's terminal, Return included.
let working: string | undefined

export class Runner {
  pending: Pending = { dirty: false, before: lastSnapshot() }
  paused = false

  /** Null when done, otherwise the reason it was not. */
  async step(s: Step): Promise<string | null> {
    if (!isMessage(s) && userTookOver()) {
      this.paused = true
      return 'the user took the mouse'
    }
    const front = mac.frontmostApp()
    if (s.action !== 'activate_app' && isDirty(s)) {
      if (ASSISTANT.test(front)) return `${front} is off limits; open the app to use first`
      if (!working && TERMINAL.test(front)) return `${front} is in front; open the app to use first`
      const app = working ?? this.pending.before?.frontmostApp
      if (app && !(await focusIs(app)))
        return `${mac.frontmostApp()} is in front, not ${app}, so nothing was done; open the app to use`
    }
    this.pending = await settleBefore(s, this.pending)
    const done = await runStep(s, this.pending)
    if (typeof done === 'string') return done
    const now = mac.frontmostApp()
    const url = s.action === 'activate_app' && /^https?:/i.test(s.name!)
    const already = s.action === 'activate_app' && now === front && !url
    if (s.action === 'activate_app') {
      // A url may still be on its way to a browser that is not in front yet.
      working = url ? undefined : now && now !== front ? now : s.name
    } else if (s.action === 'click') working = mac.frontmostApp() || working
    // Finding a target settled everything before it.
    if (s.at != null) this.pending = { dirty: false, before: lastSnapshot() }
    // Nothing will change when the app was in front all along.
    if (isDirty(s) && !already) this.pending.dirty = true
    if (done.mayNavigate || url) this.pending.mayNavigate = true
    return null
  }
}
