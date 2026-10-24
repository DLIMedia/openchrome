// Package schemas embeds the OpenChrome tool and protocol schemas. These JSON
// files are the single source of truth: the Go MCP server serves them from
// tools/list, and the extension imports the same files to validate arguments.
package schemas

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"sort"
	"strings"
)

//go:embed tools/*.json errors.json
var files embed.FS

// Tool is one tool definition file in schemas/tools.
type Tool struct {
	Name        string          `json:"name"`
	Title       string          `json:"title,omitempty"`
	Description string          `json:"description"`
	InputSchema json.RawMessage `json:"inputSchema"`
	Annotations json.RawMessage `json:"annotations,omitempty"`
	// TimeoutMs is how long the MCP server waits for the browser.
	TimeoutMs int `json:"timeoutMs,omitempty"`
	// Permission is the permission type the extension checks (informational here).
	Permission string `json:"permission,omitempty"`
}

// Tools returns all tool definitions sorted by name.
func Tools() ([]Tool, error) {
	entries, err := fs.ReadDir(files, "tools")
	if err != nil {
		return nil, err
	}
	var tools []Tool
	for _, e := range entries {
		if !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		data, err := files.ReadFile("tools/" + e.Name())
		if err != nil {
			return nil, err
		}
		var t Tool
		if err := json.Unmarshal(data, &t); err != nil {
			return nil, fmt.Errorf("%s: %w", e.Name(), err)
		}
		if t.Name+".json" != e.Name() {
			return nil, fmt.Errorf("%s: name %q does not match file name", e.Name(), t.Name)
		}
		tools = append(tools, t)
	}
	sort.Slice(tools, func(i, j int) bool { return tools[i].Name < tools[j].Name })
	return tools, nil
}

// ErrorCodes returns the documented error codes.
func ErrorCodes() (map[string]string, error) {
	data, err := files.ReadFile("errors.json")
	if err != nil {
		return nil, err
	}
	var doc struct {
		Codes map[string]string `json:"codes"`
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, err
	}
	return doc.Codes, nil
}
