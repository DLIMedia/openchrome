# OpenCode setup

1. Install the extension and the CLI, then run `openchrome install` and
   `openchrome doctor` (see `docs/onboarding.md`).
2. Add the MCP server to your OpenCode config (`~/.config/opencode/opencode.json`
   for all projects, or `opencode.json` in a project):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "openchrome": {
      "type": "local",
      "command": ["/home/you/.local/bin/openchrome", "mcp"],
      "enabled": true
    }
  }
}
```

3. Restart OpenCode. The tools appear as `openchrome_*`.

If OpenCode reports `[browser_not_connected]`, Chrome is not running with the
extension, or the native host is not registered: run `openchrome doctor`.
Logs: `openchrome logs mcp` and `openchrome logs native-host` print the paths.
