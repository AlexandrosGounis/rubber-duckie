# What each file in `mcp/` does

The code there has no comments. This is what they said.

| File            | What to know                                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rpc.ts`        | Speaks MCP over stdio by hand. The SDK and zod would make the plugin 30 times bigger, too big for Claude's directory to read.                                 |
| `steps.ts`      | The step language: one short line per step instead of a JSON object, because the model pays most for the tokens it writes.                                    |
| `runner.ts`     | Runs steps one at a time, from a finished script or from a model that is still writing.                                                                       |
| `execute.ts`    | Runs one step: finds its target, checks the right app is in front, acts.                                                                                      |
| `targets.ts`    | Turns a step's target (id, visible text or `x,y`) into an element or point.                                                                                   |
| `run.ts`        | Executes the steps and answers with the next piece of the text feed.                                                                                          |
| `feed.ts`       | The feed's memory: the current state, which ids are resolved from, and the last one the model was told about, which updates are compared with.                |
| `state.ts`      | Element ids that survive across snapshots, and the diff between two states.                                                                                   |
| `slim.ts`       | Decides what in a snapshot is worth a token.                                                                                                                  |
| `format.ts`     | Pure rendering: elements become the shortest lines the model can still act on.                                                                                |
| `look.ts`       | Answers a question about the screen without sending the screen.                                                                                               |
| `tabs.ts`       | Opens urls and finds the way back to open ones. Browsers show only titles on tabs, so the position is remembered, then checked.                               |
| `native.ts`     | Loads the `mac_input` addon. Coordinates are global display points from the top left, the same for Accessibility and `CGEvent`.                               |
| `pointer.ts`    | Talks to the `pointer_overlay` helper, which draws circles, the duck, captions and the purple cursor. It starts on first use and ends after its last message. |
| `message.ts`    | Guidance for the person at the screen. Nothing is clicked or captured, so it costs one pipe write.                                                            |
| `screenshot.ts` | The fallback when text isn't enough. It uses the system tools, so the app that launched the server needs Screen Recording.                                    |
| `live.ts`       | Live mode, not in the plugin: each step runs as soon as its line is written, and what changed is sent back unasked.                                           |
| `session.ts`    | Live mode's warm `claude` process, one per task. It hands over each line as soon as it is complete.                                                           |
