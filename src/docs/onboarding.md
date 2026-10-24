# Getting started

## 1. Install the extension

Development: `make build`, then in `chrome://extensions` enable Developer
mode and **Load unpacked** → `apps/extension/dist`.

## 2. Install the CLI and connect it to Chrome

```bash
./bin/openchrome install      # or packaging/install.sh / the Windows installer
./bin/openchrome doctor
```

`doctor` should report the native host registered and the extension
connected. If the extension shows "Not connected", reload it at
`chrome://extensions` after installing.

## 3. Connect your agent

OpenCode (`~/.config/opencode/opencode.json` or a project `opencode.json`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "openchrome": {
      "type": "local",
      "command": ["/absolute/path/to/openchrome", "mcp"],
      "enabled": true
    }
  }
}
```

Any other MCP client works the same way: run `openchrome mcp` over stdio.

## 4. Or use the side panel

Click the OpenChrome toolbar button (or press Alt+Shift+O). In Settings →
Assistant choose Anthropic or an OpenAI-compatible endpoint (OpenAI,
OpenRouter, Ollama, LM Studio, …), add a key if needed, and press Test
connection.

## First things to try

```text
List my Chrome tabs and summarize the active one.
Open http://localhost:8700/forms.html and fill in the profile for Ada Lovelace.
```

The first time the agent reads or acts on a site, OpenChrome asks. Choose
**Allow once**, **Always allow on this site**, or **Deny**. Settings →
Permissions shows and revokes what you allowed.
