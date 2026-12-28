# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Rubber Duckie (package name: `rubber-duckie`) — a macOS plugin that gives Claude or Codex the real mouse and keyboard, and describes the screen as text (Accessibility tree) instead of screenshots or video. It is a stdio MCP server in plain Node plus a small native addon. No Electron, no API key.

## Commands

```bash
yarn test             # vitest run (tests/ — single file: yarn vitest run tests/mcp-feed.test.ts)
yarn lint             # ESLint with cache
yarn typecheck        # mcp/
yarn mcp:build        # compile mcp/ to out/mcp (what scripts/mcp-*.mjs run)
yarn native:build     # rebuild native/build/Release
yarn plugin:build     # rebuild plugin/server after any change in mcp/ or native/ (output is committed)
node scripts/mcp-smoke.mjs   # read-only check against the real screen
```

Use **yarn**, not npm.

## Architecture

- `mcp/` — the MCP server: protocol over stdio (`rpc.ts`, by hand, so the bundle stays under the 256 KiB Claude's directory can read; the SDK is only for tests and scripts), step language (`steps.ts`), step runner and its typing guards (`runner.ts`), text feed (`feed.ts`, `format.ts`, `slim.ts`), live mode (`live.ts`, not in the plugin).
- `native/src/` — `mac_input.mm` (AX capture, CGEvent input, accessibility checks) and `pointer_overlay.m` (click-through helper that draws the duck, circles, captions and cursor). Build output in `native/build/` is gitignored.
- `plugin/` — what people install. Codex reads `plugin.json` + `mcp.json`, Claude reads `.claude-plugin/plugin.json` + `.mcp.json`; keep the versions equal, also in `mcp/server.ts`. Claude starts `node server/index.cjs` directly, because its directory refuses shell launchers. Codex uses `server/start.sh`, which finds Node, because apps opened from the Dock get a bare PATH. Marketplaces: `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`.
- `scripts/` — `build-plugin.mjs`, plus the live eval, comparison and smoke scripts (`mcp-*.mjs`). All but the smoke test drive the real mouse and keyboard.
- `bench/` + `PLAN.md` — raw benchmark rows, and the numbers and next steps drawn from them.

## Code style

- Prettier: single quotes, no semicolons, 100 char width, no trailing commas. 2-space indent, LF.
- Keep files small (~120 lines) and split by responsibility.
- Comments: none in `mcp/`; what each file is for is in `docs/mcp.md`, so update it when that changes. Elsewhere, one short header at the top of a file, nothing below it.
- Types: no `any`, casts or `!`. Model variants as unions (`Step`, `Action`) and annotate parsed JSON.
