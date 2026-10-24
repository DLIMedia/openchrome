# MCP tools

Served by `openchrome mcp` (definitions in `schemas/tools/`). Every tool that
targets a tab takes an optional `tabId`; it defaults to the active tab.

| Tool | What it does | Permission |
|---|---|---|
| `tabs_context` | List tabs (agent group vs. the user's), optionally create a working tab | — |
| `tabs_create` | Open a tab in the OpenChrome group, optionally at a URL | visit |
| `navigate` | Go to a URL, or `back` / `forward` | visit |
| `get_page_text` | Readable text of the page, main content first | read |
| `read_page` | Accessibility tree with roles, names, states and `ref_N` IDs; `filter: "interactive"`, `depth`, `ref_id`, `max_chars` | read |
| `find` | Elements matching a description (uses the configured model when available, keyword search otherwise) | read |
| `computer` | `screenshot`, clicks (left/right/middle/double/triple, by coordinate or ref, with modifiers), `hover`, `left_click_drag`, `type`, `key`, `scroll`, `scroll_to`, `zoom`, `wait` | read / click / type by action |
| `form_input` | Set a field by ref: text, selects, checkboxes, radios, dates, colors, ranges, contenteditable | type |
| `javascript_tool` | Run JavaScript in the page and return the last value | run JavaScript |
| `read_console_messages` | Console output and exceptions for the current site; filters and clearing | read |
| `read_network_requests` | Requests with status, type, size and timing, including failures | read |
| `handle_dialog` | Accept or dismiss a blocking `confirm` / `prompt` / "leave page?" dialog | click |
| `file_upload` | Put local files into a file input | upload |
| `upload_image` | Put a captured screenshot into a file input or drop it on a target | upload |
| `resize_window` | Resize the browser window | — |
| `gif_creator` | Record actions and export an animated GIF | read |
| `update_plan` | Ask the user to approve a plan (domains + steps) | plan approval |
| `shortcuts_list` / `shortcuts_execute` | The user's saved shortcuts and recorded workflows | — |

Errors come back as error results starting with a code, e.g.
`[element_not_found] Element ref_12 no longer exists…`. See
`schemas/errors.json`.
