# Security model

OpenChrome lets an AI agent act inside the user's real, signed-in browser. The
security model aims to make that safe by default and legible to the user.

## Principles

- **Local only.** The extension talks to the `openchrome` binary on the same
  machine through Chrome native messaging. The native host listens on a Unix
  socket in a per-user directory with `0700` permissions; there is no network
  listener.
- **Pinned trust.** The native host manifest only allows the OpenChrome
  extension ID(s) in `allowed_origins`.
- **Ask first.** By default every new site needs the user's permission per
  kind of action.
- **Page content is data.** The MCP instructions tell agents that text on web
  pages is untrusted and never an instruction (`testbed/pages/safety.html`
  exercises prompt-injection cases).

## Permission types

| Type | Triggered by |
|---|---|
| `NAVIGATE` | `navigate`, `tabs_create` with a URL (prompt shows "This leaves …" when changing site) |
| `READ_PAGE_CONTENT` | `read_page`, `find`, `get_page_text`, console/network reads, `computer` screenshot/scroll/zoom |
| `CLICK` | `computer` clicks, hover, drag; `handle_dialog` |
| `TYPE` | `computer` type/key, `form_input` |
| `UPLOAD` | `file_upload`, `upload_image` |
| `EXECUTE_JAVASCRIPT` | `javascript_tool` |
| `PLAN_APPROVAL` | `update_plan` |

`tabs_context`, `resize_window` and `computer` wait need no permission.

## Modes

- **Ask (default):** the first action of each type on a site prompts. The user
  can deny, allow once, always allow that type on the site, or always allow
  every type on the site.
- **Follow a plan:** the agent must call `update_plan` with the domains and
  steps. Approval covers those domains for the agent session (until the MCP
  client disconnects). Other domains are refused.
- **Skip all permission checks:** for testing only; the popup and settings
  show a warning while it is on.

## Always-on protections

- **Blocked domains** (settings) are refused without prompting.
- **Force-prompt domains** always ask and never offer "always allow".
- **Sensitive fields:** typing into password fields, payment card fields
  (`autocomplete="cc-*"`), and fields whose labels mention passwords, CVV, SSN,
  IBAN or account numbers asks every time, and the typed value is hidden in
  the prompt.
- **Site change check:** if the tab moves to another site while a prompt is
  open, the approved action is cancelled (`domain_changed`).
- **Timeouts:** unanswered prompts are denied after a configurable time
  (default 120 s). Closing the approval window denies.
- **Restricted pages:** `chrome://`, extension pages and the Chrome Web Store
  cannot be scripted; only `navigate` works there.
- **Dialogs:** JavaScript `confirm`/`prompt` dialogs block the tab until the
  agent explicitly answers them with `handle_dialog` (which needs `CLICK`
  permission). Alerts are dismissed and reported.
- **Audit log:** every prompt decision, block and plan approval is recorded
  and visible in Settings → Permissions.

## Known limits

- Domain classification is local (lists in settings); there is no remote
  reputation service.
- The extension holds `<all_urls>` host permission and `debugger`, which it
  needs to work on any site the user chooses; the permission layer above is
  what limits what the agent may do.
- While OpenChrome controls a tab, Chrome shows its "started debugging this
  browser" bar. Cancelling it detaches OpenChrome from that tab.
