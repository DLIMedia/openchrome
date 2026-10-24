# Packaging and release

`./scripts/release.sh [version]` (or `make release`) produces in `dist/`:

| Artifact | Use |
|---|---|
| `openchrome-<v>-{linux,darwin,windows}-{amd64,arm64}[.exe]` | The CLI / MCP server / native host. Static, no runtime dependencies. |
| `openchrome-extension-<v>.zip` | The extension with the pinned development key (load unpacked; ID `ljohjnkpnajohkcndhgjdlcbhohjpnkl`). |
| `openchrome-extension-store-<v>.zip` | Chrome Web Store upload (the `key` field removed; the store assigns the ID). |
| `SHA256SUMS` | Checksums. |

Pushing a `v*` tag runs `.gitea/workflows/release.yml`, which tests and
uploads the artifacts.

## Installing the CLI

- **Linux / macOS:** `packaging/install.sh ./openchrome-<v>-<os>-<arch>`
  copies the binary to `~/.local/bin`, clears the macOS quarantine flag and
  runs `openchrome install`.
- **Windows:** build `packaging/windows/installer.iss` with Inno Setup
  (`iscc /DAppVersion=<v> /DSourceExe=…`). It installs per user, adds the
  folder to `PATH` and registers the host for every supported browser under
  `HKCU`; uninstalling unregisters it.
- **Any OS:** `openchrome install [--browser auto|all|chrome,edge,…] [--extension-id ID]`.
  `auto` registers Chrome plus every detected Chromium browser (Chromium,
  Edge, Brave, Vivaldi, Chrome Beta, Arc on macOS).

When the extension is published, pass its store ID once with
`openchrome install --extension-id <id>` (or bake it into
`nativehost.NewManifest`) so the host accepts it alongside the dev ID.

## Chrome Web Store notes

Permission justifications for the listing:

| Permission | Why |
|---|---|
| `debugger` | Trusted mouse and keyboard input, screenshots, console and network reading through the DevTools protocol on tabs the user lets the agent control |
| `<all_urls>` host access, `scripting` | Read and fill pages on whichever site the user asks for help with; every action is gated by OpenChrome's per-site permission prompts |
| `tabs`, `tabGroups` | List tabs for the agent; keep agent-opened tabs in an "OpenChrome" group |
| `nativeMessaging` | Talk to the local `openchrome` program that connects AI agents such as OpenCode |
| `sidePanel` | The assistant UI |
| `storage` | Settings, permissions, saved chats and shortcuts (local only) |
| `alarms` | Reconnecting to the local program; scheduled shortcuts |
| `downloads` | Saving GIF recordings when asked |
| `notifications` | Reporting the result of scheduled shortcuts |

The listing should state clearly that pages are read and controlled only on
request, that permissions are per site, and that nothing is sent anywhere
except the model provider the user configures.
