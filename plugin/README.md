# Rubber Duckie plugin

Lets Claude or Codex use your Mac: open apps and websites, click, type, read the screen and circle
the answer in red. It reads the screen as text through macOS Accessibility instead of sending a
screenshot after every step, which costs less and is usually faster.

## Install

Needs an Apple Silicon Mac and [Node](https://nodejs.org) 18 or later. No API key.

**Claude Code**

```bash
claude plugin marketplace add AlexandrosGounis/rubber-duckie
claude plugin install rubber-duckie@rubber-duckie
```

**Codex and the ChatGPT desktop app**

```bash
codex plugin marketplace add AlexandrosGounis/rubber-duckie
codex plugin add rubber-duckie@rubber-duckie
```

Then allow the app you run it from (ChatGPT, Claude or your terminal) in System Settings → Privacy &
Security → **Accessibility**. Allow **Screen Recording** too if you want screenshots, which are used
only when text is not enough. Start a new chat afterwards.

## Try it

- Open Wikipedia, find the article on rubber duck debugging and circle when it was last edited.
- What chip and how much memory does this Mac have? Show me in System Settings.
- Find the most-commented story on Hacker News and open its comments.

It also works by voice where the app lets voice use plugins.

## Tools

| Tool         | What it does                                                |
| ------------ | ----------------------------------------------------------- |
| `act`        | Runs steps such as `open`, `click`, `type`, `key`, `circle` |
| `look`       | Reads the screen as text, or only the lines you search for  |
| `screenshot` | Takes a picture, for canvas and images                      |

## Safety and privacy

- It uses your real mouse and keyboard. Move the mouse and it stops.
- It types only into the app it is working in, never into a terminal it did not open, and never into
  ChatGPT, Codex or Claude.
- It is told to ask before it buys, sends, posts, deletes or changes settings. That is an
  instruction to the model, not a lock, so keep approvals on for anything that matters.
- Everything runs on your Mac and the plugin has no server of its own. What it reads from the screen
  goes to the model you are using, like anything else in the chat.

## Troubleshooting

- **"Accessibility permission is missing"**: allow the app that started it, then quit and reopen it.
- **The tools do not show up**: check `node --version`; Claude runs the `node` on your PATH. In Codex,
  set `DUCKIE_NODE` to the full path of a specific Node.
- Anything else: [open an issue](https://github.com/AlexandrosGounis/rubber-duckie/issues).

`server/` is built from [`mcp/`](../mcp) and [`native/`](../native) with `yarn plugin:build`.
