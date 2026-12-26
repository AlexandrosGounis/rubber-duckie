<div align="center">

<img src="assets/duck.png" width="120" alt="🐤">

# Rubber Duckie

**A duck that controls your mouse and keyboard to get things done for you.**

<br>

[![Download](https://img.shields.io/badge/Download-000000?style=for-the-badge&logo=apple&logoColor=white)](https://pub-c06d04936aec4ea1bbf1ec145ae2fbb0.r2.dev/rubber-duckie-1.0.0.dmg)
<br>

[![License: MIT](https://img.shields.io/badge/License-MIT-2e7d32?style=flat-square)](LICENSE)
&nbsp;
[![Stack: Electron + React](https://img.shields.io/badge/Stack-Electron%20%2B%20React-007bff?style=flat-square)](#)
&nbsp;
[![Tool: Claude Code](https://img.shields.io/badge/Tool-Claude%20Code-ba6e52?style=flat-square)](#)

<br>

<img src="assets/main-readme.jpeg" alt="Rubber Duckie" width="820">

</div>

<br>

## What it is

Rubber Duckie is a floating window (like Spotlight) that runs Claude in a loop until it completes what you ask for. It has access to move your mouse and keyboard on your behalf and it narrates its thinking while it works.

During each round, instead of providing Claude with a screenshot of your entire desktop, Rubber Duckie reads your screen using Accessibility and core system APIs and then passes an object to Claude, which is much faster. The default models used are from the Haiku series due to their speed and efficiency.

This is an alternative solution to computer-vision where every element on the screen is described as text instead of sending heavy images with RGB values.

First launch walks you through everything: macOS permissions, installing Claude Code (it can do that for you, right from the app), and signing in, then the duck appears.

## Use it inside Claude or ChatGPT

The same screen reading and mouse control also comes as a small plugin, without the app. It needs an Apple Silicon Mac and [Node](https://nodejs.org) 18 or later.

```bash
# Claude Code
claude plugin marketplace add AlexandrosGounis/rubber-duckie
claude plugin install rubber-duckie@rubber-duckie

# Codex and the ChatGPT desktop app
codex plugin marketplace add AlexandrosGounis/rubber-duckie
codex plugin add rubber-duckie@rubber-duckie
```

Permissions, examples and safety notes are in [plugin/README.md](plugin/README.md).

## How to run

Built with Electron, Vite, TypeScript, and React, on top of the [Claude Code](https://claude.com/claude-code) CLI.

```bash
yarn              # install
yarn dev          # run in development
yarn build:mac    # build the macOS app
```

_No API keys needed, Rubber Duckie runs on your Claude Code subscription. Optional integration credentials live in `.dev.vars`: copy `.dev.vars.example` and fill in what you use._

## License

MIT
