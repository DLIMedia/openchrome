# Troubleshooting

| Symptom | Fix |
|---|---|
| `[browser_not_connected]` | Chrome must be running with the extension enabled. Run `openchrome doctor`; if the host is not registered run `openchrome install`, then reload the extension. |
| Extension says "Specified native messaging host not found" | The manifest is missing for this browser: `openchrome install --browser <name>`. |
| "Access to the specified native messaging host is forbidden" | The extension ID is not in `allowed_origins`. Re-run `openchrome install --extension-id <id>`. |
| `[debugger_attach_failed]` | DevTools or another debugging extension is attached to the tab. Close DevTools for that tab. |
| `[restricted_page]` | `chrome://` pages, other extensions and the Chrome Web Store cannot be controlled. Navigate to a normal site. |
| `[dialog_open]` | A `confirm()` / `prompt()` dialog is blocking the tab; call `handle_dialog`. |
| `[permission_denied]` | The user declined, a prompt timed out, or (in plan mode) the site is not in the approved plan. |
| The "debugging this browser" bar | Expected while OpenChrome controls a tab. Closing it detaches; OpenChrome re-attaches on the next action. Settings → Diagnostics → Detach from all tabs detaches everything. |

Prompts to ask your agent

- Run `openchrome doctor` and explain any failed checks.
- Read the last 50 lines of the OpenChrome native host log (`openchrome logs native-host` prints the path).
