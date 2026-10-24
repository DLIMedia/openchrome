# Testing OpenChrome

OpenChrome is tested at five levels. Everything except the live evals runs in CI.

| Layer | Command | What it covers |
|---|---|---|
| Go unit | `make test-go` | Native messaging framing, the socket relay (routing, concurrency, progress, shutdown), MCP JSON-RPC, manifest generation, schema validity |
| Extension unit | `make test-ext` | Schema validator, URL helpers, key parsing, screenshot scaling, accessibility tree, `find`, `form_input`, permission domain matching, model providers (SSE parsing, request shapes), image compaction, the agent loop |
| End-to-end | `make e2e` (`make e2e-headed` to watch) | Every tool through the real stack, permissions with real prompts, the side panel assistant with a scripted model |
| Live evals | see below | The side panel assistant with a real model on natural-language tasks |
| Manual smoke | checklist below | Things automation cannot see |

## The end-to-end harness

`test/e2e` uses Playwright to start Playwright's bundled Chromium (branded
Chrome ignores `--load-extension`) with:

- the unpacked extension from `apps/extension/dist` (its ID is pinned by the
  manifest `key`, so it is always `ljohjnkpnajohkcndhgjdlcbhohjpnkl`);
- a temporary profile whose `NativeMessagingHosts/` folder holds a manifest
  pointing at a freshly built `openchrome` binary (Chromium reads per-profile
  host manifests, so the real Chrome configuration is never touched);
- `OPENCHROME_RUNTIME_DIR` / `OPENCHROME_LOG_DIR` set to a temporary folder, so
  the native host's socket and logs are isolated.

Each test then spawns the real `openchrome mcp` and speaks MCP to it, exactly
like OpenCode would. Results are verified through the testbed's state API.
The global setup builds the Go binary, the extension and the testbed SPA; set
`E2E_SKIP_BUILD=1` to reuse existing builds.

Spec files:

- `01-connection` — handshake, tab tools, page text, structured errors, reconnect after the native host dies
- `02-read` — `read_page` (names, states, refs, frames, shadow DOM, hidden elements, size limits, stale refs), `find`
- `03-computer` — trusted clicks of every kind, hover, drag (pointer and HTML5), keyboard chords, typing, scrolling, zoom, screenshot scaling at 2x DPR
- `04-forms` — `form_input` on every input type and on React controlled inputs
- `05-diagnostics` — console, network, JavaScript, dialogs, uploads, window resize
- `06-permissions` — ask / follow-a-plan modes through the real approval window
- `07-sidepanel` — the assistant loop, inline prompts, Stop, restricted pages, saved chats
- `90-evals` — live evals (skipped unless enabled)

Playwright auto-dismisses JavaScript dialogs on pages it controls; tests that
need OpenChrome to see a dialog register a no-op `page.on('dialog')` listener.

## The testbed

`go run ./testbed/server` (or `make testbed`) serves `testbed/pages` on
http://localhost:8700 and http://127.0.0.1:8700 — two origins, so cross-site
behavior can be tested locally. Pages cover forms, ARIA widgets, mouse and
keyboard interactions, scrolling, frames and shadow DOM, dynamic content,
dialogs, console/network generators, navigation, an article, tables, a
6,000-element stress page, uploads, a fake login, a prompt-injection page and
a React SPA at `/spa/`.

Every page includes `testbed.js`, which exposes:

- `window.__testbed.getState()` — values of every control plus page-specific state
- `window.__testbed.events` — a log of events with `isTrusted`, keys, modifiers and coordinates
- a visible event log panel (bottom right) that marks untrusted events

## Live evals

`test/evals/tasks.json` lists natural-language tasks with a state check and,
optionally, text the final answer must contain.

```bash
OPENCHROME_EVAL=1 ANTHROPIC_API_KEY=sk-ant-... pnpm --dir test/e2e test specs/90-evals.spec.ts
# or an OpenAI-compatible endpoint
OPENCHROME_EVAL=1 OPENCHROME_EVAL_PROVIDER=openai OPENAI_BASE_URL=http://localhost:11434/v1 \
  OPENCHROME_EVAL_MODEL=qwen2.5vl pnpm --dir test/e2e test specs/90-evals.spec.ts
```

`OPENCHROME_EVAL_ONLY=forms-basic,widgets-tab` runs a subset;
`OPENCHROME_EVAL_MIN=0.8` changes the pass-rate gate (default 0.7). Results are
written to `test/evals/results/`.

## Manual smoke checklist

Run against real Google Chrome before a release:

1. `make build && ./bin/openchrome install`, load `apps/extension/dist` unpacked, `./bin/openchrome doctor` is all green.
2. Click the toolbar button: the side panel opens. Alt+Shift+O toggles it.
3. In OpenCode with the MCP server configured, ask it to list tabs and summarize the active tab.
4. Ask it to fill `http://localhost:8700/forms.html`; approve the prompts; check the approval window looks right and the "debugging this browser" bar appears.
5. Cancel the debugging bar: the next tool call re-attaches cleanly.
6. Settings → Permissions: grants and history reflect what you approved; revoking works.
7. Configure a provider in Settings → Assistant, press Test connection, then run a task from the side panel and press Stop mid-way.
8. Restart Chrome: the extension reconnects to the native host without user action.
