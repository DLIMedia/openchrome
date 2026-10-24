# Plan and status

Goal: an OpenCode-compatible Chrome extension with functional parity with
Anthropic's Claude in Chrome — same powers, same operating model, same
permission model — built independently (no Anthropic code, prompts, assets or
services).

Architecture: a TypeScript MV3 extension that does all browser work, plus one
Go binary (`openchrome`) that is the MCP server, the native messaging host, the
installer and the doctor. See `docs/architecture.md`.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0. Cleanup and test foundation | Remove the Wails companion; two-part layout; pinned extension ID; testbed + Playwright harness; verify per-profile native host manifests and Playwright/`chrome.debugger` coexistence | Done |
| 1. Walking skeleton | MCP stdio server, native host framing, socket bridge, per-OS install, doctor; extension native port; `tabs_context`, `tabs_create`, `navigate`, `get_page_text` | Done |
| 2. CDP engine and core tools | Debugger sessions, trusted input, screenshots with scaling, accessibility tree with refs, `find`, `form_input`, `javascript_tool`, console/network, dialogs, uploads, resize | Done |
| 3. Permissions and safety | Per-site/per-action grants, ask / follow-a-plan / skip modes, approval window, blocked and force-prompt lists, sensitive fields, site-change cancellation, `update_plan`, audit log | Done |
| 4. Side panel agent | Side panel UI, agent loop, Anthropic / OpenAI-compatible / mock providers, inline prompts, Stop, chat history, live eval suite | Done |
| 5. Parity and polish | Model-assisted `find`, GIF recording, shortcuts and `/commands`, workflow recording, scheduling, diagnostics, release packaging | Done |

## Parity with Claude in Chrome

| Claude in Chrome | OpenChrome |
|---|---|
| `computer` (clicks, type, key, scroll, scroll_to, drag, zoom, hover, screenshot, wait) | Same actions, plus `middle_click` |
| `read_page`, `find`, `get_page_text`, `navigate`, `form_input`, `javascript_tool` | Same |
| `read_console_messages`, `read_network_requests`, `resize_window`, `file_upload`, `upload_image`, `gif_creator`, `update_plan`, `shortcuts_list`, `shortcuts_execute` | Same |
| `tabs_context_mcp`, `tabs_create_mcp` | `tabs_context`, `tabs_create` (one set for MCP and the side panel) |
| — | `handle_dialog` (answers `confirm`/`prompt` dialogs explicitly) |
| Ask / follow a plan / skip permission modes, once / always grants | Same, plus "every action on this site" and an audit log |
| Remote domain classification | Local blocked / force-prompt lists |
| Side panel with Claude | Side panel with any Anthropic or OpenAI-compatible model |
| Native messaging to Claude Code / Desktop | Native messaging to any MCP client through `openchrome mcp` |
| Workflow recording with narration, scheduled prompts | Recording without narration, scheduled shortcuts |
| Quick mode (compact command language) | Not implemented |
| Remote MCP servers inside the side panel | Not implemented |

## Not done / next

- Run the manual smoke checklist (`docs/testing.md`) in real Google Chrome;
  automated tests use Playwright's Chromium.
- Run the live eval suite with a real model and set a pass-rate target.
- Test install and uninstall on macOS and Windows (code is cross-compiled and
  vetted, not exercised).
- Publish to the Chrome Web Store and add the store ID to the host manifest.
- Possible additions: quick mode, speech narration for workflow recording,
  remote MCP servers in the side panel, reading cross-origin iframe contents
  in `read_page` (today: screenshot and coordinates only).
