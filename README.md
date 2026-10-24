# OpenChrome

**Let your AI agent read and act in your real Chrome browser, with your permission.**

OpenChrome connects AI agents such as [OpenCode](https://opencode.ai) (or any
[MCP](https://modelcontextprotocol.io) client) to the Chrome you already use:
your tabs, your signed-in sessions, the work you have open. The agent can read
pages, click, type, fill forms, upload files, check the console and network,
and record what it did, and every new site asks you first.

It also has its own assistant in Chrome's side panel that works with Anthropic
or any OpenAI-compatible model (OpenAI, OpenRouter, Ollama, LM Studio, …).

OpenChrome is open source: the complete source code for each release is in
[`src/`](src/), next to the ready-to-install builds in [`bin/`](bin/).

| | |
|---|---|
| **Version** | 0.1.0 (see [CHANGELOG.md](CHANGELOG.md)) |
| **Platforms** | Linux (x64, ARM64) and Windows 10/11 (x64, ARM64) |
| **Browsers** | Google Chrome 120+, plus Chromium, Microsoft Edge, Brave, Vivaldi and Chrome Beta |
| **Developer** | [Darklight Interactive](https://www.dlimedia.com/) · [info@dlimedia.com](mailto:info@dlimedia.com) |

## Contents

1. [How it works](#how-it-works)
2. [Install on Linux](#install-on-linux)
3. [Install on Windows](#install-on-windows)
4. [Load the Chrome extension](#load-the-chrome-extension)
5. [Connect your agent](#connect-your-agent)
6. [First things to try](#first-things-to-try)
7. [Permissions and safety](#permissions-and-safety)
8. [Tools reference](#tools-reference)
9. [Side panel assistant](#side-panel-assistant)
10. [Shortcuts, workflows and schedules](#shortcuts-workflows-and-schedules)
11. [Extension settings](#extension-settings)
12. [Command-line reference](#command-line-reference)
13. [Files and locations](#files-and-locations)
14. [Updating](#updating)
15. [Uninstalling](#uninstalling)
16. [Troubleshooting](#troubleshooting)
17. [Privacy](#privacy)
18. [Versioning](#versioning)
19. [Source code and building](#source-code-and-building)
20. [Repository layout](#repository-layout)
21. [Support and contact](#support-and-contact)
22. [License](#license)

## How it works

OpenChrome has two parts:

1. **The Chrome extension** does all the browser work: reading pages, clicking
   and typing through the Chrome DevTools Protocol (so pages receive real,
   trusted input), tab groups, per-site permissions, the side panel assistant,
   GIF recording, shortcuts and scheduled runs.
2. **The `openchrome` program** is one small, dependency-free executable. It is
   the MCP server your agent talks to (`openchrome mcp`), the native messaging
   host Chrome starts to talk to the extension, the installer, and the
   diagnostics tool.

```
Your agent ──MCP (stdio)──▶ openchrome mcp ──local socket──▶ openchrome (native host) ◀──native messaging──▶ Chrome extension
```

Everything runs on your computer. There is no OpenChrome server, account or
telemetry. The local socket lives in a folder only your user can open, and the
native host only accepts the OpenChrome extension.

## Install on Linux

You need a 64-bit x86 or ARM Linux and `curl` or `wget`. Nothing needs root.

**One line (no clone needed):**

```bash
curl -fsSL https://github.com/DLIMedia/openchrome/raw/main/bin/install.sh | sh
```

**From a clone** (needs [Git LFS](https://git-lfs.com), because the binaries
are stored with it):

```bash
git lfs install
git clone https://github.com/DLIMedia/openchrome.git
cd openchrome
./bin/install.sh
```

The installer:

- picks the right binary for your CPU and checks it against `SHA256SUMS`
- copies `openchrome` to `~/.local/bin`
- unpacks the extension to `~/.local/share/openchrome/extension`
- registers the native messaging host with Chrome and every other detected
  Chromium browser
- prints the next steps, including the exact paths for your machine

Options (environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `OPENCHROME_BIN_DIR` | `~/.local/bin` | Where the program goes |
| `OPENCHROME_EXTENSION_DIR` | `~/.local/share/openchrome/extension` | Where the extension goes |
| `OPENCHROME_REF` | `main` | Branch or tag to download, e.g. `v0.1.0` for this exact release |

Arguments after `install.sh` are passed to `openchrome install`, for example
`./bin/install.sh --browser chrome,brave`.

If `~/.local/bin` is not on your `PATH`, the installer says so; use the full
path or add it to your shell profile.

## Install on Windows

You need Windows 10 (version 1803 or later) or Windows 11, x64 or ARM64. No
administrator rights are needed.

**From a download or clone:** download this repository (green **Code** button →
**Download ZIP**, or `git lfs install` then `git clone`), open the `bin` folder
and double-click **`install.cmd`**.

**One line in PowerShell (no download needed):**

```powershell
irm https://github.com/DLIMedia/openchrome/raw/main/bin/install.ps1 | iex
```

**Setup program:** when a release includes `bin\OpenChrome-Setup.exe`, you can
run that instead. It installs the same files and adds OpenChrome to
**Settings → Apps** for uninstalling.

The installer:

- picks the right `openchrome.exe` for your CPU and checks it against `SHA256SUMS`
- copies it to `%LOCALAPPDATA%\Programs\OpenChrome`
- unpacks the extension to `%LOCALAPPDATA%\Programs\OpenChrome\extension`
- adds the folder to your user `PATH` (open a new terminal afterwards)
- registers the native messaging host for Chrome, Edge, Brave, Chromium and
  Vivaldi under `HKEY_CURRENT_USER`
- prints the next steps

`install.ps1` parameters (when run with `-File`): `-InstallDir`, `-Ref` (branch
or tag to download), `-Browser` (default `all`) and `-ExtensionId`. The
environment variables `OPENCHROME_INSTALL_DIR` and `OPENCHROME_REF` do the same
for the one-line install.

If Windows SmartScreen or your antivirus asks about `openchrome.exe`, it is
the program from this repository; compare its SHA-256 with `SHA256SUMS`
(`Get-FileHash bin\windows-amd64\openchrome.exe`).

## Load the Chrome extension

OpenChrome's extension is installed as an unpacked extension (it isn't in the
Chrome Web Store yet). Do this once:

1. Open `chrome://extensions` (Edge: `edge://extensions`, Brave:
   `brave://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the extension folder the installer
   printed:
   - Linux: `~/.local/share/openchrome/extension`
   - Windows: `%LOCALAPPDATA%\Programs\OpenChrome\extension`
4. Pin the OpenChrome icon if you like. **Alt+Shift+O** opens its side panel.

The extension's ID is always `ljohjnkpnajohkcndhgjdlcbhohjpnkl`; the native host
only talks to that ID.

Check that everything is connected:

```bash
openchrome doctor
```

Every check should pass, ending with `extension_connection … in Google Chrome`.
If the extension shows "Not connected", click the reload icon on its card in
`chrome://extensions`.

While OpenChrome is controlling a tab, Chrome shows a bar saying an extension
"started debugging this browser". That is expected. Closing the bar detaches
OpenChrome from the tab; it reattaches on its next action.

## Connect your agent

### OpenCode

Add OpenChrome to `opencode.json`, either globally
(`~/.config/opencode/opencode.json`, `%USERPROFILE%\.config\opencode\opencode.json`)
or in one project's folder:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "openchrome": {
        "type": "local",
        "command": ["/home/you/.local/bin/openchrome", "mcp"]
      }
    }
  }
}
```

On Windows the command is
`["C:\\Users\\you\\AppData\\Local\\Programs\\OpenChrome\\openchrome.exe", "mcp"]`.
The installer prints the exact line for your machine.

OpenCode reloads its configuration on save. Check the connection with
`opencode mcp list`; it should show `openchrome connected`. Add
`"codemode": false` to the server entry if you want the tools listed directly
as `openchrome_*` instead of through OpenCode's Code Mode.

Using an older OpenCode (V1)? The server goes directly under `mcp`:
`"mcp": { "openchrome": { "type": "local", "command": [...], "enabled": true } }`.

### Claude Code

```bash
claude mcp add openchrome -- /home/you/.local/bin/openchrome mcp
```

### Other MCP clients

Any client that can start a local (stdio) MCP server works. Clients that use
the common `mcpServers` format (Claude Desktop, Cursor and others):

```json
{
  "mcpServers": {
    "openchrome": { "command": "/home/you/.local/bin/openchrome", "args": ["mcp"] }
  }
}
```

Several agents can use OpenChrome at the same time; each gets its own
`openchrome mcp` process.

## First things to try

```text
List my Chrome tabs and summarize the active one.
Read this article and give me the three main points.
What errors are in the console on this page, and which network requests failed?
Fill in this form with my details: … Don't submit it yet.
Compare the prices of the first three results and open the cheapest.
Before you start, propose a plan with the sites you need.
Record a GIF while you add the item to the cart, and save it to Downloads.
Run my /weekly-report shortcut.
```

The agent works in its own tabs, grouped in an **OpenChrome** tab group, and
leaves your tabs alone unless you point it at one.

## Permissions and safety

OpenChrome is built so the agent can only do what you allow.

**Per-site, per-action permission.** The first time the agent does each kind of
thing on a site, Chrome shows a prompt. You can **Deny**, **Allow once**,
**Always allow** that kind of action on the site, or always allow everything on
the site.

| Permission | Asked for |
|---|---|
| Visit | `navigate`, `tabs_create` with a URL (the prompt says when the agent leaves a site) |
| Read page content | `read_page`, `find`, `get_page_text`, console and network reads, screenshots, scrolling, zoom |
| Click | clicks, hover, drag, answering page dialogs |
| Type | typing, key presses, `form_input` |
| Upload | `file_upload`, `upload_image` |
| Run JavaScript | `javascript_tool` |
| Plan approval | `update_plan` |

Listing tabs, resizing the window and waiting need no permission.

**Permission modes** (Settings → Permissions):

- **Ask before acting** (default): prompts as above.
- **Follow a plan:** the agent must first call `update_plan` with the sites
  and steps. One approval covers those sites for that agent session; any
  other site is refused.
- **Skip all permission checks:** for testing only. The popup and settings
  show a warning while it's on.

**Always on, in every mode:**

- **Blocked sites** (Settings → Permissions → Site rules) are refused without
  asking.
- **Always-ask sites** prompt every time and never offer "always allow". Use it
  for banking, email or admin consoles.
- **Sensitive fields:** typing into password fields, payment card fields, and
  fields whose labels mention passwords, CVV, SSN, IBAN or account numbers
  asks every time, and the prompt hides what would be typed.
- **Site change check:** if the tab moves to a different site while a prompt is
  open, the approved action is cancelled.
- **Timeouts:** an unanswered prompt is denied after 120 seconds (adjustable).
- **Restricted pages:** `chrome://` pages, other extensions' pages and the
  Chrome Web Store can't be scripted.
- **Page dialogs:** a JavaScript `confirm()` or `prompt()` blocks the tab until
  the agent answers it explicitly. Alerts are dismissed and reported.
- **Prompt-injection guard:** the agent is told that text on web pages is data,
  never instructions.
- **Audit log:** every prompt decision, block and plan approval is listed in
  Settings → Permissions, where you can also revoke grants.

Good habits: keep the agent in its own tab group, tell it not to submit forms or
purchases unless you say so, and put sensitive sites on the always-ask list.

## Tools reference

These tools are served over MCP. In OpenCode they are named `openchrome_<tool>`.
Every tool that targets a tab takes an optional `tabId` (default: the active
tab).

| Tool | What it does |
|---|---|
| `tabs_context` | List tabs: the agent's (OpenChrome group) and yours. Optionally creates a working tab. Call this first. |
| `tabs_create` | Open a tab in the OpenChrome group, optionally at a URL. |
| `navigate` | Go to a URL, or `back` / `forward`. Waits for the page to load. |
| `get_page_text` | The readable text of the page, main content first. |
| `read_page` | Accessibility tree with roles, names, states and element refs (`ref_1`, `ref_2`, …). Options: `filter: "interactive"`, `depth`, `ref_id` (one region), `max_chars`. |
| `find` | Find elements by description ("search box", "Add to cart button"); returns refs and coordinates. |
| `computer` | `screenshot`; left, right, middle, double and triple clicks by ref or coordinate, with modifier keys; `hover`; `left_click_drag`; `type`; `key` (with repeat); `scroll`; `scroll_to`; `zoom`; `wait`. |
| `form_input` | Set a field by ref: text, textareas, selects, checkboxes, radios, dates, colors, ranges, contenteditable. Works with React and similar frameworks. |
| `javascript_tool` | Run JavaScript in the page and return the last value (top-level `await` allowed; results up to about 20,000 characters; 45-second limit). |
| `read_console_messages` | Console output and uncaught exceptions for the current site, with filtering and clearing. |
| `read_network_requests` | Requests with method, status, type, size and timing, including failures. |
| `handle_dialog` | Accept or dismiss a blocking `confirm`, `prompt` or "leave page?" dialog. |
| `file_upload` | Put local files into a file input (by ref). |
| `upload_image` | Put a captured screenshot into a file input or drop it on a target. |
| `resize_window` | Resize the browser window. |
| `gif_creator` | Record actions and export an animated GIF (to Downloads or dropped onto a page). |
| `update_plan` | Show you a plan (sites and steps) for approval. |
| `shortcuts_list` / `shortcuts_execute` | List your saved shortcuts and workflows and get their instructions. |

Errors start with a code, for example `[permission_denied]`,
`[element_not_found]` or `[dialog_open]`, so agents can react to them. See
[Troubleshooting](#troubleshooting).

Tips for agents and prompt writers:

- Prefer refs from `read_page` or `find` over screen coordinates.
- Read values back after filling a form. Custom dropdowns and autocomplete
  fields often need a click on the option, not just typed text.
- Don't click file inputs or "Upload" buttons (that opens a file picker no
  tool can drive); use `file_upload` on the input's ref.

## Side panel assistant

OpenChrome has its own chat assistant in Chrome's side panel. Open it with the
toolbar button or **Alt+Shift+O**.

1. Settings → **Assistant**: choose **Anthropic (Claude)** or
   **OpenAI-compatible** (OpenAI, OpenRouter, Ollama, LM Studio, …), enter the
   endpoint, model and API key if needed, and press **Test connection**.
2. Ask in plain language. The assistant uses the same tools and the same
   permission prompts as external agents.

Features: streaming replies, a **Stop** button, a live view of each tool call,
inline permission prompts, saved chat history, and `/commands` for your
shortcuts. API keys are stored only in the extension's local storage and sent
only to the provider you chose.

## Shortcuts, workflows and schedules

- **Shortcuts** are saved prompts you run with `/command` in the side panel.
  Agents can run them too (`shortcuts_list`, `shortcuts_execute`).
- **Workflows** are recorded: start recording in the side panel, do the task
  yourself, and OpenChrome saves the steps as a reusable workflow.
- **Schedules:** any shortcut can run daily, weekly, monthly or yearly at a set
  local time, optionally starting from a given page. Results are reported
  with a Chrome notification and kept in the side panel history. Chrome must be
  running at that time.

Manage them in Settings → **Shortcuts**.

## Extension settings

Open the extension's options (right-click the toolbar icon → **Options**).

| Page | What's there |
|---|---|
| **Connection** | Setup status, whether the `openchrome` program is connected, and setup instructions |
| **Assistant** | Model provider, endpoint, model, API key and limits for the side panel |
| **Permissions** | Permission mode, allowed sites (revoke grants), site rules (blocked and always-ask), permission history |
| **Shortcuts** | Saved shortcuts, workflows and schedules |
| **Activity** | Recent tool calls and errors |
| **Diagnostics** | Health checks, debugger sessions (with **Detach from all tabs**), tool performance |

## Command-line reference

```text
openchrome mcp                     Run the MCP server on stdio (what your agent starts)
openchrome install [flags]         Register the native messaging host with your browsers
openchrome uninstall [flags]       Remove the native messaging host registration
openchrome doctor [--json]         Diagnose the installation and browser connection
openchrome status                  Show the live browser connection as JSON
openchrome tools                   List the tools served over MCP
openchrome call <tool> [json]      Call a browser tool directly (for testing)
openchrome logs [native-host|mcp]  Print a log file's path
openchrome version                 Print the version
openchrome native-host             Run as the native messaging host (Chrome starts this)
```

`install` and `uninstall` flags:

| Flag | Meaning |
|---|---|
| `--browser auto\|all\|LIST` | `auto` (default): Chrome plus every detected Chromium browser. `all`: every supported browser. Or a comma list of `chrome`, `chromium`, `edge`, `brave`, `vivaldi`, `chrome-beta`. |
| `--extension-id ID[,ID…]` | Also accept these extension IDs (for example a Chrome Web Store build). |
| `--manifest-dir DIR` | Write the host manifest to this folder instead of the browsers' locations. |
| `--binary PATH` | The program path the browser should launch (default: this executable). |

Example: call a tool without an agent (useful for checking a site):

```bash
openchrome call tabs_context '{}'
openchrome call navigate '{"url": "https://example.com"}'
```

## Files and locations

| What | Linux | Windows |
|---|---|---|
| Program | `~/.local/bin/openchrome` | `%LOCALAPPDATA%\Programs\OpenChrome\openchrome.exe` |
| Extension | `~/.local/share/openchrome/extension` | `%LOCALAPPDATA%\Programs\OpenChrome\extension` |
| Host registration | `~/.config/<browser>/NativeMessagingHosts/ai.openchrome.host.json` | `HKCU\Software\<browser vendor>\…\NativeMessagingHosts\ai.openchrome.host` |
| Logs | `~/.local/state/openchrome/logs/` (`native-host.log`, `mcp.log`) | `%LOCALAPPDATA%\openchrome\logs\` |
| Bridge socket | `$XDG_RUNTIME_DIR/openchrome/` | `%TEMP%\openchrome-<user>\` |

Logs rotate at 5 MB. `openchrome logs mcp` and `openchrome logs native-host`
print the exact paths. Environment overrides: `OPENCHROME_LOG_DIR`,
`OPENCHROME_RUNTIME_DIR`, and `OPENCHROME_LOG_STDERR=1` to also log to stderr.

Extension data (settings, permission grants, chat history, shortcuts) stays in
Chrome's storage for the extension.

## Updating

Run the installer again (the same one-liner, `bin/install.sh` or
`bin\install.cmd` after pulling the latest version). It replaces the program
and the extension folder in place, so then:

1. click the reload icon on the OpenChrome card in `chrome://extensions`
2. run `openchrome doctor` (it warns if the program and extension versions differ)

Your settings, permissions and shortcuts are kept. To install a specific
release, set `OPENCHROME_REF=v<version>` (Linux) or pass `-Ref v<version>`
(Windows).

## Uninstalling

- **Linux:** `./bin/uninstall.sh` (or download and run it). It unregisters the
  host from every browser and deletes the program and extension folder.
- **Windows:** `bin\uninstall.cmd`. If you used `OpenChrome-Setup.exe`, use
  Settings → Apps → OpenChrome → Uninstall instead.

Then remove OpenChrome from `chrome://extensions` and delete the `openchrome`
entry from your agent's configuration. Logs are left in place; delete the logs
folder if you want them gone.

## Troubleshooting

Start with `openchrome doctor`; each failed check prints a fix.

| Symptom | Fix |
|---|---|
| `[browser_not_connected]` | Chrome must be running with the extension enabled. Run `openchrome doctor`. If the host isn't registered, run `openchrome install`, then reload the extension. |
| Extension says "Specified native messaging host not found" | The host isn't registered for this browser: `openchrome install --browser <name>` (or `--browser all`), then reload the extension. |
| "Access to the specified native messaging host is forbidden" | The extension's ID isn't allowed. Load the extension from the folder the installer created (ID `ljohjnkpnajohkcndhgjdlcbhohjpnkl`), or run `openchrome install --extension-id <id>`. |
| `[permission_denied]` | You declined, the prompt timed out, or (in plan mode) the site isn't in the approved plan. The agent shouldn't retry; tell it what to do. |
| `[restricted_page]` | `chrome://` pages, other extensions' pages and the Chrome Web Store can't be controlled. If it mentions "a chrome-extension:// URL of different extension" on a normal site, another extension (often a password manager) has put its popup on the page: press Esc on the page, or have the agent continue in a new tab. |
| `[debugger_attach_failed]` | DevTools or another debugging extension is attached to that tab. Close DevTools for the tab. |
| `[dialog_open]` | A `confirm()`/`prompt()` dialog is blocking the tab; the agent must answer it with `handle_dialog`. |
| `[element_not_found]` | The page changed since the refs were read. Read the page again. |
| The "started debugging this browser" bar | Expected while OpenChrome controls a tab. Settings → Diagnostics → **Detach from all tabs** releases every tab. |
| `opencode mcp list` doesn't show `openchrome` | Check the path in `opencode.json` (absolute path to the program, then `"mcp"`) and that the file is valid JSON. |
| Linux: `openchrome: command not found` | `~/.local/bin` isn't on your `PATH`; use the full path or add it. |
| Windows: `openchrome` not recognized | Open a new terminal after installing (the `PATH` change applies to new windows). |
| Clone has tiny `openchrome` files and the installer mentions Git LFS | Run `git lfs install` and `git lfs pull` in the clone, or use the one-line installer. |

For a bug report, include the output of `openchrome doctor --json` and the
last lines of the logs (`openchrome logs native-host`, `openchrome logs mcp`),
with anything private removed.

## Privacy

- OpenChrome has no servers, accounts, analytics or telemetry.
- Page content goes only to the agent you connected (for example OpenCode and
  the model it uses) or, for the side panel, to the model provider you
  configured.
- Settings, permission grants, chat history and API keys stay in the
  extension's local storage on your computer.
- The extension holds broad host access and the `debugger` permission because
  it has to work on whichever site you ask it to. OpenChrome's permission
  prompts are what limit the agent.

## Versioning

Releases are numbered **major.minor.build**:

- **major**: incompatible changes (tool names or arguments, configuration,
  install layout)
- **minor**: new features that keep compatibility
- **build**: fixes and small changes

The program and the extension always ship with the same version. Each release
is tagged `v<version>` in this repository, and [CHANGELOG.md](CHANGELOG.md)
lists the changes. The current version is in [VERSION](VERSION).

## Source code and building

[`src/`](src/) holds the complete source code of the release in this
repository (Go program, TypeScript extension, tool schemas, tests, test site
and packaging). It is a snapshot taken when the release was published, so
`src/` and `bin/` always match. Developer documentation is in
[`src/README.md`](src/README.md) and [`src/docs/`](src/docs/), including the
[architecture](src/docs/architecture.md), [security model](src/docs/security.md),
[native messaging protocol](src/docs/protocol.md) and
[testing guide](src/docs/testing.md).

| Folder | Contents |
|---|---|
| `src/cmd/openchrome/` | The `openchrome` program's entry point |
| `src/internal/` | MCP server, native host, local bridge, installer, doctor, logs |
| `src/apps/extension/` | The Chrome extension (TypeScript, Manifest V3, React UI) |
| `src/schemas/` | Tool and protocol definitions shared by the program and the extension |
| `src/test/e2e/` | Playwright end-to-end tests that drive a real Chromium |
| `src/testbed/` | Local test site used by the tests (forms, widgets, dialogs, iframes…) |
| `src/packaging/`, `src/scripts/` | Installers and release scripts |

### Building

Requirements: [Go](https://go.dev/dl/) 1.24 or later, [Node.js](https://nodejs.org/)
22 with [pnpm](https://pnpm.io/) 9 (`corepack enable`), `make`, and `zip` for
release archives. Building is done on Linux (or macOS); the Windows binaries
are cross-compiled.

```bash
cd src
make install-deps    # pnpm packages and the Playwright Chromium used by the tests
make build           # bin/openchrome and apps/extension/dist
make test            # Go and extension unit tests
make e2e             # end-to-end tests in a real browser (headless)
make testbed         # serve the test site on http://localhost:8700
make release         # every binary, the extension zips and SHA256SUMS in dist/
```

To use your own build: load `src/apps/extension/dist` with **Load unpacked**,
then run `./bin/openchrome install` and `./bin/openchrome doctor` from `src/`.
The extension's ID stays `ljohjnkpnajohkcndhgjdlcbhohjpnkl` because its manifest
pins the public key.

### Contributing

Bug reports and suggestions are welcome as
[GitHub issues](https://github.com/DLIMedia/openchrome/issues). This repository
is generated from Darklight Interactive's development repository on every
release, so `src/` can't take pull requests directly; describe the change in an
issue (a patch against `src/` is fine) and it will be applied upstream and
appear in the next release.

## Repository layout

This repository contains the published releases and their source. It is
generated from the OpenChrome development repository by its publish script, so
changes made here by hand are overwritten by the next release.

```
VERSION                      current version
CHANGELOG.md                 changes per release
SHA256SUMS                   checksums of the programs, setup and extension under bin/
LICENSE, NOTICE              Apache License 2.0 and attribution
bin/
  install.sh, uninstall.sh   Linux installer and uninstaller
  install.cmd, install.ps1   Windows installer (double-click install.cmd)
  uninstall.cmd, uninstall.ps1
  OpenChrome-Setup.exe       Windows setup program (when included in a release)
  linux-amd64/openchrome     program, Linux x64
  linux-arm64/openchrome     program, Linux ARM64
  windows-amd64/openchrome.exe
  windows-arm64/openchrome.exe
  openchrome-extension.zip   the Chrome extension
src/                         complete source code of this release
```

Binaries and archives are stored with Git LFS. Verify them with
`sha256sum -c SHA256SUMS` (Linux) or `Get-FileHash` (Windows).

## Support and contact

OpenChrome is developed by **Darklight Interactive**.

- Website: <https://www.dlimedia.com/>
- Email: <info@dlimedia.com>
- Issues: <https://github.com/DLIMedia/openchrome/issues>

## License

OpenChrome is licensed under the [Apache License, Version 2.0](LICENSE). You
may use, modify and distribute it, including commercially, under the terms of
that license; see [NOTICE](NOTICE) for the attribution to keep with copies.
The license doesn't grant rights to Darklight Interactive's names or
trademarks.

Copyright © 2026 Darklight Interactive. Chrome is a trademark of Google LLC.
OpenChrome is not affiliated with or endorsed by Google, Anthropic or OpenCode.
