package schemas

import (
	"encoding/json"
	"testing"
)

var validPermissions = map[string]bool{"none": true, "read": true, "navigate": true, "click": true, "type": true, "upload": true, "plan": true, "execute": true}

func TestToolSchemasAreWellFormed(t *testing.T) {
	tools, err := Tools()
	if err != nil {
		t.Fatal(err)
	}
	if len(tools) == 0 {
		t.Fatal("no tools embedded")
	}
	for _, tool := range tools {
		if tool.Description == "" {
			t.Errorf("%s: missing description", tool.Name)
		}
		if !validPermissions[tool.Permission] {
			t.Errorf("%s: invalid permission %q", tool.Name, tool.Permission)
		}
		var schema struct {
			Type       string                     `json:"type"`
			Properties map[string]json.RawMessage `json:"properties"`
			Required   []string                   `json:"required"`
		}
		if err := json.Unmarshal(tool.InputSchema, &schema); err != nil {
			t.Errorf("%s: inputSchema: %v", tool.Name, err)
			continue
		}
		if schema.Type != "object" {
			t.Errorf("%s: inputSchema type must be object", tool.Name)
		}
		for _, r := range schema.Required {
			if _, ok := schema.Properties[r]; !ok {
				t.Errorf("%s: required field %q not in properties", tool.Name, r)
			}
		}
		for name, raw := range schema.Properties {
			var prop map[string]any
			if err := json.Unmarshal(raw, &prop); err != nil {
				t.Errorf("%s.%s: %v", tool.Name, name, err)
				continue
			}
			if prop["description"] == nil {
				t.Errorf("%s.%s: missing description", tool.Name, name)
			}
		}
	}
}

func TestErrorCodes(t *testing.T) {
	codes, err := ErrorCodes()
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []string{"browser_not_connected", "timeout", "permission_denied", "domain_changed", "tab_not_found"} {
		if codes[c] == "" {
			t.Errorf("missing error code %s", c)
		}
	}
}
