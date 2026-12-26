# Text-feed computer use: next steps and testing

Branch `new/mcp-text-feed`. Nothing is committed yet. Registered for this project with
`claude mcp add duckie` (local scope).

## The idea

Instead of streaming the screen as video, describe it as text built from the Accessibility and
CoreGraphics APIs (windows, buttons, fields, with coordinates) and send the model only what
changed after each action. Pixels are a fallback for when the text is not enough.

## Where we are

Built:

- `mcp/`: a stdio MCP server (plain Node, no Electron) on top of the existing `mac_input` addon.
- Three tools: `act` (a script with one step per line, so a whole task fits in one call), `look`
  (read the page, or search all of it with `q`) and `screenshot` (the fallback).
- A step's target is an id, visible text or `x,y`. Text is waited for, and scrolled to when it is
  out of view. An unreadable line stops the script before anything runs.
- Text feed: prose and table rows are joined into plain lines, controls are `12 Search`-style lines
  without coordinates, and nothing the model cannot use is sent. 2,000 characters at most;
  after that only changes ("gone: 18-20", "no change").
- Takeover guard: if the real mouse moved since the last action, the next call does nothing and
  returns the fresh state.
- `scripts/mcp-smoke.mjs`: read-only check of the server.
- `scripts/mcp-eval.mjs` + `scripts/mcp-eval-scenarios.mjs`: the live eval.
- `tests/mcp-feed.test.ts`, `tests/mcp-steps.test.ts`: unit tests for the feed and the step language.

Verified (2026-12-20, the first version with 13 tools):

- Typecheck, lint and the full suite pass (11 feed tests).
- Live eval on `claude-opus-5-5`: 6/6 scenarios pass (`browser` failed once on a flaky URL read in
  the verifier, since fixed with a retry; the model had reached the right page).

  | scenario | seconds | tool calls | screenshots | feed chars/call | input tokens |
  | -------- | ------- | ---------- | ----------- | --------------- | ------------ |
  | textedit | 22      | 5          | 0           | 1,762           | 67k          |
  | settings | 8       | 2          | 0           | 2,011           | 25k          |
  | browser  | 15      | 2          | 0           | 6,532           | 32k          |
  | finder   | 13      | 2          | 0           | 3,549           | 29k          |
  | canvas   | 11      | 4          | 2           | 360             | 37k          |
  | drag     | 10      | 2          | 0           | 822             | 24k          |

- Zero screenshots outside `canvas`; `screenshot` shows window contents and its pixel-to-point
  mapping is good enough to hit a canvas-only button. The model batches heavily (2 to 5 calls per
  task).
- A hand-driven Skyscanner search in Chrome (cookie banner, sign-in popup, one-way, destination
  autocomplete, month picker, price calendar, sort by cheapest) finished on text alone.

Fixed after that run:

- Labels were cut at 100 characters in the addon, which hid flight times. `captureUI` takes a
  third `maxText` argument and `find` uses it to return full text.
- A full state was resent whenever half the lines were new. Now only when 80% are.
- Same-named elements ("Close" x3) are matched by position first, so their ids no longer shift
  when another one appears.
- Dropped the text node that repeats its control's label and window/group lines that repeat the
  title; the header URL is cut at 160 characters.
- New `drag` tool (drag and drop, or press-and-hold with no destination) on new `mouseButton` /
  `dragMouse` addon functions, with a `drag` eval scenario.
- With two windows of one app (two Chrome profiles), the background window's page filled the
  feed and hid the front one. Background standard windows are now one `Window … ="background
window"` line; dialogs and popovers are still walked.
- New `point` tool: a red arrow with an optional label beside an element, for steps that belong
  to the user. Drawn by `native/src/pointer_overlay.m`, a 63 KB click-through AppKit helper the
  server spawns on first use; no Electron. Comes from the upper left, switches side at screen
  edges, hides on the next action.
- `point` with only text shows a red caption (commentary, "done", "waiting for you"). Messages
  disappear when the user clicks, scrolls or types, on the next action, or on timeout.
- Purple pointer while the agent acts: the helper hides the system cursor and draws its own,
  reverting 2.5s after the last action or at once when the user takes the mouse. Writing the
  system pointer-colour setting was tried first; macOS does not apply it live. `DUCKIE_CURSOR=0`
  turns it off.
- Focus guard: keystrokes are refused when the app in front is not the one the model last saw or
  activated (a batch once kept typing after Finder took focus).
- Speed: per-call log now splits act / settle / capture time. The front app comes from
  `GetFrontProcess` instead of a 50ms run-loop pump on every capture, the settle poll gap is
  100ms and the fixed activation wait is 250ms. The same two YouTube batches went from 2.4s and
  2.2s to 1.5s and 1.1s.
- `scripts/mcp-bridge.mjs` keeps one server alive so a shell can drive it call by call.

Not verified yet:

- Variance (each scenario ran once or twice) and other models.
- Multi-display, non-Retina, apps with poor accessibility.

## Comparison (2026-12-25)

`scripts/mcp-compare.mjs` on `claude-opus-5-6` at medium effort, five runs per setup, medians. Raw rows:
`bench/2026-12-25-compare.ndjson` (13-tool version) and `bench/2026-12-25-compare-slim.ndjson` (this one).

| task                               | setup              | seconds | tokens added by the task | cost   |
| ---------------------------------- | ------------------ | ------- | ------------------------ | ------ |
| Wikipedia: search, read a date     | duckie             | 8.3     | 574                      | $0.006 |
|                                    | duckie, 13 tools   | 15.2    | 11,759                   | $0.111 |
|                                    | screenshots        | 15.4    | 3,453                    | $0.040 |
|                                    | browser-use 1.0.12 | 7.5     | 395                      | $0.011 |
| Hacker News: most-commented story  | duckie             | 16.6    | 2,812                    | $0.034 |
|                                    | duckie, 13 tools   | 14.6    | 11,507                   | $0.111 |
|                                    | screenshots        | 19.8    | 6,589                    | $0.071 |
|                                    | browser-use 1.0.12 | 9.2     | 772                      | $0.019 |
| System Settings: read chip, memory | duckie             | 8.1     | 173                      | $0.006 |
|                                    | duckie, 13 tools   | 7.9     | 2,122                    | $0.035 |
|                                    | screenshots        | 8.8     | 3,172                    | $0.032 |

- Every run passed except one of the 13-tool version, which stopped because the mouse was in use.
- Tool definitions per request: 1,047 tokens (13 tools: 4,328, screenshots: 2,289, browser-use: 3,068).
- "screenshots" is `scripts/mcp-pixels.mjs`, a stand-in: our own input code with a 1366x768 image
  after every step. It is not Anthropic's computer use tool, which has not been run here.
- Cheaper models, three runs per task, all passed. Median cost for Wikipedia / Hacker News /
  Settings: Sonnet 5.6 $0.007 / $0.018 / $0.003, Haiku 5.5 $0.0009 / $0.0025 / $0.0005. Haiku needs
  about twice as long on Hacker News (31 s, 8 requests).
- The six eval scenarios pass, `textedit` and `finder` four times each.

### Against Skydive

Not run here; this is list-price arithmetic. Skydive costs 50 credits a minute at Default
(https://help.openai.com/articles/20001745). Dividing OpenAI's credit rate card by its API prices
gives $0.04 a credit, so about $2 a minute or $0.033 a second. A duckie task at $0.006 to $0.034
equals 0.2 to 1 second of that. Subscriptions discount it, and price is not compute cost.

Do not argue from raw pixels. Models bill about one token per 28x28 patch, so a 1366x768 screenshot
is 3.1 million values but only 1,372 tokens. Raw values are the argument for bandwidth, not price.

Next: time the same three tasks in Skydive (free for eligible customers up to 60 minutes a week until
2027-01-02) and run Claude's own computer use on them.

## Live mode (2026-12-26)

MCP is round-based: the client runs a tool only once the whole call is written, then the model waits for
the result. `mcp/live.ts` drops that. One warm `claude` process streams plain step lines, each line runs
as soon as it is complete, and what changed on screen is sent back without being asked for.

`node scripts/mcp-live.mjs "task" --model claude-opus-5-6` (default model: Haiku 5.5, low effort)

| task                                | rounds        | live, Opus 5.6 low   | live, Haiku 5.5       |
| ----------------------------------- | ------------- | -------------------- | --------------------- |
| Skyscanner: SKG to Venice, 1-15 Jan | 59 s, $0.28   | 36 s; 28 s, $0.08    | not done in 42 s      |
| Wikipedia: read a date              | 8.3 s, $0.006 | 5.7 s, 7.6 s, $0.020 | 5.2 s, 11.9 s, $0.001 |

- Few runs: one for Skyscanner in rounds, two per live cell. The Wikipedia rounds figure is the median of
  five at medium effort. The Opus live runs cost more there because each starts with a cold cache.
- First action after 1.6 to 2.5 s, once 4.7 s. A warm reply starts in 0.5 to 1.3 s; that is the floor.
- Haiku reacts fastest but plans badly (it stepped through the days one by one).
- Fixed on the way: waits end when the screen is still instead of after 6 s; `open <url>`; `key enter`.
- Safety: input only goes to the app the agent opened or clicked in, and never to a terminal it did not
  open. The 13-tool version typed a url and Return into the user's terminal when it came to the front.

Guidance on screen: live mode captions each stage (`say`), circles the answer in red with a reason
(`circle`), and can stop to `ask`. Marks add up and stay for two minutes or until the user clicks, scrolls or
types, also after the run has ended. Drawn by the same native helper as the arrow.

The same search in EUR with these: 18.8 s (one day checked live, $0.08) and 38.5 s (four days, $0.17). The
second lost 8 to 10 s to pages it left before reading. Since then each `look` is answered on the page it was
written for, waits for a new page to fill in, and a url that is already open is switched to.

Next: AXObserver events instead of polling, Opus planning with Haiku acting, a process kept warm between
tasks, and one MCP tool that hands a whole task to live mode.

## Step 1: run the live eval

```bash
yarn mcp:build
node scripts/mcp-smoke.mjs          # read-only sanity check first
node scripts/mcp-eval.mjs           # all six scenarios, about 2 minutes
node scripts/mcp-eval.mjs textedit  # or one at a time
```

It drives the real mouse and keyboard; moving the mouse pauses the action in progress. Needs
Accessibility and Screen Recording for the launching terminal. Knobs: `DUCKIE_EVAL_MODEL`,
`DUCKIE_EVAL_EFFORT`, `DUCKIE_EVAL_TIMEOUT_MS`. Results land in the temp directory printed at the
end.

## Step 3: remaining trouble spots

- Settle timing: an action returning "no UI change" because the capture ran too early, or 1.2s
  wasted on real no-ops.
- Chrome builds its accessibility tree lazily: the first state after a navigation can list only
  the browser chrome, costing one `wait`.
- Menus can list each item twice (Chrome exposes the popup and the native menu).
- Text fields whose name is their own content can show confusing lines in the feed.
- macOS autocorrect rewrites typed text about 350 ms later. `act` now waits and shows the changed
  text, but the model still has to undo it.
- Takeover false positives if the mouse is nudged between tasks.

## Step 4: widen the test

- Add a model comparison run (`DUCKIE_EVAL_MODEL=claude-haiku-5-5`, and Sonnet) on the same
  scenarios for speed and pass rate.
- Run each scenario three times to see variance; a single pass proves little.
- Harder scenarios: a multi-step web form, a native app with poor accessibility (Electron app,
  a game), a task across two apps, a long page that needs scrolling, a dialog that interrupts.
- Multi-display and a non-Retina display for coordinate checks.
- Use it from an interactive Claude Code session, not only `claude -p`:

```bash
claude mcp add duckie -- node /Users/alex/rubber-duckie/out/mcp/server.js
```

## Step 5: missing capabilities

- Native screenshots through ScreenCaptureKit, replacing the `screencapture` + `sips` shell-out,
  plus a real Screen Recording permission check.
- A true push stream: AXObserver notifications so the server learns about changes instead of
  polling, exposed as MCP resource updates. Only worth it if polling proves to be the bottleneck.
- Voice input. Out of scope until the text feed is proven.

## Step 6: decide the shape of the repo

Open decisions for after the eval:

- Remove the Electron app (duckie panel, scheduler, onboarding) or keep it beside the server.
  The server currently carries its own copies of the settle and slimming logic from
  `src/main/computer/snapshot.ts`; whichever side survives should own them.
- How the server ships: run from the repo, or a packaged binary so Accessibility attaches to a
  stable app identity instead of whatever terminal launched it.
- Update `CLAUDE.md` once the direction is settled.
