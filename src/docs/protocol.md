# Protocol

One JSON envelope (`schemas/protocol/message.schema.json`,
`internal/protocol/protocol.go`, `apps/extension/src/shared/protocol.ts`) is
used on two links:

- **MCP server ⇄ native host:** Unix socket, newline-delimited JSON.
- **Native host ⇄ extension:** Chrome native messaging: a 4-byte little-endian
  length, then UTF-8 JSON. Host → extension messages are limited to 1 MiB;
  extension → host messages to 64 MiB (screenshots travel this way).

## Messages

| Type | Direction | Purpose |
|---|---|---|
| `hello` | client → host, extension → host | Introduce yourself. Clients send `client_id` and `client_name` (the MCP client's name from `initialize`); the extension sends `version` and `extension: {id, version, browser}`. |
| `welcome` | host → client, host → extension | Handshake reply with `version`, `host_pid` and (to clients) the extension info. |
| `tool_request` | client → host → extension | `{id, tool, args, client_id}`. The host rewrites `id` to its own and restores it on the way back. |
| `tool_response` | extension → host → client | `{id, result: {content: [...], isError?}}` or `{id, error: {code, message}}`. |
| `tool_progress` | extension → host → client | `{id, extend_ms}`: the tool is waiting for the user; extend the deadline. |
| `status` | client → host → client | Host and extension state, number of clients. |
| `client_connected` / `client_disconnected` | host → extension | Lets the extension show connected agents, name them in prompts, and clear their plans and prompts. |
| `ping` / `pong` | either | Liveness. |
| `log` | extension → host | Writes a line to the native host log. |

Content blocks follow MCP: `{type: "text", text}` and
`{type: "image", data, mimeType}`.

## Errors

Tool errors carry a code from `schemas/errors.json`. The MCP server returns
them to the model as an error result whose text starts with `[code]`, for
example `[permission_denied] The user declined: …`.

## MCP

`openchrome mcp` implements `initialize` (protocol versions 2025-11-25,
2025-06-18, 2025-03-26 and 2024-11-05), `ping`, `tools/list`, `tools/call`,
and empty `resources/list` / `prompts/list`. The `instructions` field tells
agents how to use the tools safely.
