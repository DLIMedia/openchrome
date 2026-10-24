// Package protocol defines the messages exchanged between the MCP server,
// the native host and the extension. See docs/protocol.md.
package protocol

import "encoding/json"

// Message types.
const (
	TypeHello              = "hello"
	TypeWelcome            = "welcome"
	TypePing               = "ping"
	TypePong               = "pong"
	TypeStatus             = "status"
	TypeToolRequest        = "tool_request"
	TypeToolResponse       = "tool_response"
	TypeToolProgress       = "tool_progress"
	TypeClientConnected    = "client_connected"
	TypeClientDisconnected = "client_disconnected"
	TypeLog                = "log"
)

// Error codes shared with the extension (schemas/errors.json).
const (
	ErrBrowserNotConnected = "browser_not_connected"
	ErrTimeout             = "timeout"
	ErrInvalidArgs         = "invalid_args"
	ErrUnknownTool         = "unknown_tool"
	ErrInternal            = "internal_error"
)

// Message is the single envelope used on both the socket and native messaging.
type Message struct {
	Type       string          `json:"type"`
	ID         string          `json:"id,omitempty"`
	Tool       string          `json:"tool,omitempty"`
	Args       json.RawMessage `json:"args,omitempty"`
	ClientID   string          `json:"client_id,omitempty"`
	ClientName string          `json:"client_name,omitempty"`
	Result     *ToolResult     `json:"result,omitempty"`
	Error      *Error          `json:"error,omitempty"`
	Version    string          `json:"version,omitempty"`
	// ExtendMs (tool_progress) asks the caller to wait this much longer,
	// for example while a permission prompt is open.
	ExtendMs int `json:"extend_ms,omitempty"`

	// Status/hello details.
	Extension *ExtensionInfo `json:"extension,omitempty"`
	HostPID   int            `json:"host_pid,omitempty"`
	Clients   int            `json:"clients,omitempty"`

	// Log forwarding from the extension.
	Level string `json:"level,omitempty"`
	Text  string `json:"text,omitempty"`
}

// ExtensionInfo describes the connected browser extension.
type ExtensionInfo struct {
	Connected bool   `json:"connected"`
	ID        string `json:"id,omitempty"`
	Version   string `json:"version,omitempty"`
	Browser   string `json:"browser,omitempty"`
}

// ToolResult mirrors an MCP CallToolResult.
type ToolResult struct {
	Content []Content `json:"content"`
	IsError bool      `json:"isError,omitempty"`
}

// Content is an MCP content block (text or image).
type Content struct {
	Type     string `json:"type"`
	Text     string `json:"text,omitempty"`
	Data     string `json:"data,omitempty"`
	MimeType string `json:"mimeType,omitempty"`
}

// Error is a structured tool or transport error.
type Error struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (e *Error) Error() string { return e.Code + ": " + e.Message }

// TextResult builds a single-text-block result.
func TextResult(text string, isError bool) *ToolResult {
	return &ToolResult{Content: []Content{{Type: "text", Text: text}}, IsError: isError}
}
