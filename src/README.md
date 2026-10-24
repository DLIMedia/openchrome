# OpenChrome

OpenChrome lets an AI agent (OpenCode, or any MCP client) read and act in your real Chrome browser — your tabs, your signed-in sessions — with your permission. It aims for functional parity with Anthropic's Claude in Chrome, built independently and open to any model.

## How it works

OpenChrome has two parts:

1. **Chrome extension** (`apps/extension`, TypeScript, Manifest V3) — does all the browser work: page reading, clicking and typing through the Chrome DevTools Protocol, tab groups, per-site permissions, the side panel assistant, GIF recording, shortcuts and scheduled workflows.
2. **`openchrome` CLI** (`cmd/openchrome`, Go) — a single binary that is the MCP server (`openchrome mcp`), the native messaging host Chrome launches, the installer, and the diagnostics tool.

```
OpenCode ──stdio MCP──▶ openchrome mcp ──unix socket──▶ openchrome (native host) ◀──native messaging──▶ extension
```

Tool definitions live once in `schemas/tools/*.json`; the Go server embeds them and the extension validates against the same files.

## Quick start (development)

```bash
make install-deps    # pnpm deps + Playwright Chromium
make build           # bin/openchrome + apps/extension/dist
./bin/openchrome install
```

Then in Chrome open `chrome://extensions`, enable Developer mode, **Load unpacked** → `apps/extension/dist`. The extension ID is pinned to `ljohjnkpnajohkcndhgjdlcbhohjpnkl` so the native host trusts it.

Connect OpenCode by adding this to `opencode.json`:

```json
{ "mcp": { "openchrome": { "type": "local", "command": ["/path/to/openchrome", "mcp"], "enabled": true } } }
```

Check everything with `./bin/openchrome doctor`.

Or use the built-in assistant: click the toolbar button (Alt+Shift+O) and pick a model in Settings → Assistant (Anthropic, or any OpenAI-compatible endpoint such as OpenAI, OpenRouter, Ollama or LM Studio).

## Tools

`tabs_context`, `tabs_create`, `navigate`, `get_page_text`, `read_page`, `find`, `computer`, `form_input`, `javascript_tool`, `read_console_messages`, `read_network_requests`, `handle_dialog`, `file_upload`, `upload_image`, `resize_window`, `gif_creator`, `update_plan`, `shortcuts_list`, `shortcuts_execute`. See `examples/mcp-tools.md`.

Every tool goes through a permission layer: the first read or action on each site asks you (allow once, always, or deny), sensitive fields always ask, and everything is logged. See `docs/security.md`.

## Testing

- `make test` — Go unit tests (race detector) and extension unit tests (Vitest)
- `make e2e` — Playwright launches Chromium with the extension and an isolated native host, starts the real `openchrome mcp`, and drives every tool, the permission prompts and the side panel against the testbed
- Live evals with a real model: see `docs/testing.md`
- `make testbed` — serve the testbed at http://localhost:8700 (also reachable as http://127.0.0.1:8700, a second origin for cross-site tests)

The testbed (`testbed/pages`) is a site full of form controls, ARIA widgets, drag-and-drop, canvases, iframes, shadow DOM, dialogs, and console/network generators. Every page exposes `window.__testbed.getState()` and an event log that records whether events were trusted, so tests can verify what really happened.

## Layout

```
apps/extension/   Chrome extension (background, cdp, tools, content, permissions, side panel, options)
cmd/openchrome/   CLI entry point
internal/         mcp, nativehost, bridge, protocol, doctor, config, logs, version
schemas/          tool + protocol schemas (single source of truth)
testbed/          test site (pages, Go server, React SPA)
test/e2e/         Playwright end-to-end tests
docs/             architecture, protocol, security, testing, packaging, plan
scripts/          release build
packaging/        install script, Windows installer
```

Release builds: `make release` (see `docs/packaging.md`).

See `docs/plan.md` for the roadmap and `PENDING.md` for current status.
