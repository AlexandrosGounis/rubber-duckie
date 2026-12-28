<div align="center">

<img src="assets/duck.png" width="120" alt="🐤">

# Rubber Duckie

**An MCP server + plugin that controls your mouse and keyboard to get things done for you.**

<br>

[![License: MIT](https://img.shields.io/badge/License-MIT-2e7d32?style=flat-square)](LICENSE)
&nbsp;
[![Type: MCP server + plugin](https://img.shields.io/badge/Type-MCP%20server%20%2B%20plugin-6f42c1?style=flat-square)](#what-it-is)
&nbsp;
[![Platform: macOS](<https://img.shields.io/badge/Platform-macOS%20(Apple%20Silicon)-007bff?style=flat-square>)](#install)
&nbsp;
[![Works with: Claude + Codex](https://img.shields.io/badge/Works%20with-Claude%20%2B%20Codex-ba6e52?style=flat-square)](#install)

</div>

<br>

## What it is

Rubber Duckie is an [MCP](https://modelcontextprotocol.io) server that lets Claude, Codex or any other MCP client use your Mac. For Claude and Codex it also comes as a plugin, so installing it takes two commands.

It opens apps and websites, clicks, types and circles the answer in red on your screen. When a step is yours, a duck points its beak at it. Move your mouse and it stops.

The server has three tools: `act` runs a list of steps, `look` reads the screen as text, and `screenshot` is there for when text is not enough.

It does not watch your screen. It reads it through the macOS Accessibility APIs, describes it to the model as text, and after each step sends only what changed.

## Why not live stream the screen?

Streaming your screen as video sounds like the obvious way to let an AI use a computer. For most tasks, text is a better fit:

- **You pay for changes, not for time.** A stream keeps sending frames while a page loads or nothing moves. Text is sent once, then only the lines that changed.
- **It reads instead of guessing.** Prices, names and dates arrive as exact characters, not as pixels to make out.
- **It knows what it is clicking.** The model picks the "Search" button by name, not by estimating where it is in a picture.
- **It is not limited to what is visible.** It can search text further down a page and scroll straight to it.
- **It shares less.** The model gets the text of the app in use, not a recording of your whole desktop.

Fewer tokens is the part we measured. Same model, same tasks, text against a screenshot after every step:

| Task                                 | Text                         | Screenshots                  |
| ------------------------------------ | ---------------------------- | ---------------------------- |
| Wikipedia: search and read a date    | 574 tokens, $0.006, 8.3 s    | 3,453 tokens, $0.040, 15.4 s |
| Hacker News: find the top discussion | 2,812 tokens, $0.034, 16.6 s | 6,589 tokens, $0.071, 19.8 s |
| System Settings: read chip, memory   | 173 tokens, $0.006, 8.1 s    | 3,172 tokens, $0.032, 8.8 s  |

_Medians of five runs on Claude Opus 5.6, counting the tokens each task added. The screenshot side is our own stand-in, and we have not benchmarked a live-streaming product. Method and raw results: [PLAN.md](PLAN.md) and [bench/](bench)._

Video is still the better choice for games, animation and apps that expose no text. When text is not enough, Rubber Duckie takes a single screenshot instead.

## Install

It needs an Apple Silicon Mac and [Node](https://nodejs.org) 18 or later.

Inside Claude Code, type:

```
/plugin marketplace add AlexandrosGounis/rubber-duckie
/plugin install rubber-duckie
```

Or from a terminal:

```bash
# Claude Code
claude plugin marketplace add AlexandrosGounis/rubber-duckie
claude plugin install rubber-duckie@rubber-duckie

# Codex and the ChatGPT desktop app
codex plugin marketplace add AlexandrosGounis/rubber-duckie
codex plugin add rubber-duckie@rubber-duckie
```

For any other MCP client, clone this repository and add the server to its config:

```json
{
  "mcpServers": {
    "duckie": { "command": "/path/to/rubber-duckie/plugin/server/start.sh" }
  }
}
```

Then allow the app you run it from in System Settings → Privacy & Security → **Accessibility**, and start a new chat.

Try: _"Find the most-commented story on Hacker News and circle it."_

More examples, permissions and safety notes are in [plugin/README.md](plugin/README.md).

## macOS APIs it uses

| API                                               | What for                                                      |
| ------------------------------------------------- | ------------------------------------------------------------- |
| Accessibility (`AXUIElement`)                     | Read the screen as text, scroll to an element, raise windows  |
| Core Graphics (`CGEvent`)                         | Move the mouse, click, drag, scroll and type                  |
| AppKit (`NSWorkspace`, `NSRunningApplication`)    | Find, open and switch apps; draw the duck, circles and labels |
| `screencapture` and `sips`, which come with macOS | Take and shrink a screenshot, only when text is not enough    |

It also makes one undocumented Core Graphics call, `CGSSetConnectionProperty`, to swap the system cursor for the purple one while the AI is moving it.

## How to build

Built with TypeScript and a small Objective-C++ addon. The server is in [mcp/](mcp), the addon in [native/](native), and what people install in [plugin/](plugin).

```bash
yarn                # install
yarn test           # run the tests
yarn native:build   # rebuild the addon (needs Xcode command line tools)
yarn plugin:build   # rebuild plugin/server after a change
```

_No API keys needed, Rubber Duckie runs inside the Claude or Codex you already use._

## License

[MIT](LICENSE), © 2026 Alexandros Gounis
