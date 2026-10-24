# Architecture

OpenChrome has two parts: a Chrome extension that does all browser work, and
one Go binary (`openchrome`) that connects agents to it.

```
                    ┌──────────────────────── openchrome (Go) ───────────────────────┐
OpenCode ──stdio──▶ │ openchrome mcp ──unix socket──▶ openchrome (native host)       │
(MCP client)        └──────────────────────────────────────────┬─────────────────────┘
                                                               │ native messaging (stdio)
                    ┌───────────────────── Chrome extension ───▼─────────────────────┐
                    │ service worker: native port · tool registry · permission       │
                    │ manager · CDP sessions (chrome.debugger) · tab groups ·        │
                    │ scheduler · workflow recorder                                  │
                    │      ▲ port                 ▲ chrome.tabs.sendMessage          │
                    │ side panel (agent loop,     content script (accessibility      │
                    │ model providers, UI)        tree, refs, form filling, text)    │
                    └────────────────────────────────────────────────────────────────┘
```

## The Go binary

`cmd/openchrome` dispatches subcommands; when Chrome launches it with a
`chrome-extension://…` argument it runs as the native messaging host.

| Package | Role |
|---|---|
| `internal/mcp` | MCP server over stdio (newline-delimited JSON-RPC 2.0). Serves `tools/list` from the embedded schemas and forwards `tools/call` to the bridge. Deadlines are per tool (`timeoutMs`) and extended by `tool_progress` messages while the user answers a prompt. |
| `internal/nativehost` | Chrome's length-prefixed framing; the host relay (socket clients ⇄ extension, request ID rewriting); per-OS manifest install (`~/.config/<browser>/NativeMessagingHosts`, macOS Application Support, Windows HKCU registry). |
| `internal/bridge` | Unix socket in a `0700` runtime dir (`$XDG_RUNTIME_DIR/openchrome` or a per-user temp dir). Each host listens on `host-<pid>.sock`; clients use the newest live one. |
| `internal/protocol` | The message envelope shared with the extension (`schemas/protocol/message.schema.json`). |
| `internal/doctor` | Installation checks: manifests, binary path, allowed origins, live connection, version match. |
| `schemas` | Embeds `schemas/tools/*.json` and `errors.json`. |

The Go side has no browser logic and no permission logic.

## The extension

| Area | Files | Role |
|---|---|---|
| Service worker | `src/background/` | Starts everything; native port with reconnect (alarms wake the worker); runtime messages for the UI; side panel host (tool calls and inline prompts over a port) |
| Tools | `src/tools/` | One module per tool and a registry. MCP requests, the side panel and scheduled runs all call `executeTool`, which validates arguments against the shared schema and runs before-execute hooks (permissions). |
| CDP | `src/cdp/` | `chrome.debugger` sessions per tab, console/network buffers, JavaScript dialog handling, trusted mouse/keyboard input, screenshots with coordinate scaling, GIF encoder |
| Content script | `src/content/` | Injected on demand as one classic script: accessibility tree and persistent refs, page text, form filling (React-safe), geometry, sensitive-field detection, workflow recorder |
| Permissions | `src/permissions/` | Modes, grants, policy lists, prompts (window or inline), plans, audit log |
| Agent | `src/agent/` | Provider-neutral messages; Anthropic, OpenAI-compatible and mock providers; system prompt; loop; image compaction; sessions |
| Side panel | `src/sidepanel/` | Chat UI, tool activity, inline prompts, Stop, history, /commands, workflow recording |
| Shortcuts | `src/shortcuts/` | Saved prompts, recorder, scheduler |
| Options | `src/options/` | Connection, Assistant, Permissions, Shortcuts, Activity, Diagnostics |

### How a click works

1. The agent calls `computer` with `{action: "left_click", ref: "ref_12"}`.
2. The registry validates the arguments and the permission manager checks
   `CLICK` for the tab's domain (prompting if needed).
3. The tool asks the content script for `ref_12`'s center (scrolling it into
   view and noting if something covers it).
4. The CDP layer attaches to the tab if needed and sends
   `Input.dispatchMouseEvent` (move, press, release). The page receives
   trusted events. If a `confirm()` opens, the input call is interrupted and
   the agent is told to use `handle_dialog`.
5. The result says what was clicked and whether the page navigated.

### Coordinates

Screenshots are scaled so the long edge is at most 1568 px and the area at
most 1.15 MP. Coordinates the model sends are in screenshot pixels and are
mapped back to CSS pixels from the current viewport, so the mapping holds at
any device pixel ratio.

## Design decisions

- **Extension-centric.** The browser state lives in the browser; the Go side
  stays a thin, stateless relay. This matches how Claude in Chrome works.
- **One tool engine.** The same registry serves MCP and the side panel, so
  behavior and permissions are identical.
- **Schemas once.** Tool definitions are JSON files used by both languages.
- **On-demand content script.** Nothing is injected into pages the agent does
  not touch.
- **Local only.** No relay servers, no telemetry, no remote classification.
