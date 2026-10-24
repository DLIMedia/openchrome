package mcp

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"strings"
	"testing"

	"openchrome/internal/protocol"
)

type fakeCaller struct{}

func (fakeCaller) CallTool(ctx context.Context, tool string, args json.RawMessage) (*protocol.ToolResult, error) {
	switch tool {
	case "tabs_context":
		return protocol.TextResult("tabs:"+string(args), false), nil
	case "navigate":
		<-ctx.Done()
		return nil, &protocol.Error{Code: protocol.ErrTimeout, Message: "too slow"}
	}
	return nil, &protocol.Error{Code: protocol.ErrBrowserNotConnected, Message: "no browser"}
}

func run(t *testing.T, s *Server, lines ...string) map[string]map[string]any {
	t.Helper()
	pr, pw := io.Pipe()
	done := make(chan struct{})
	go func() {
		_ = s.Serve(context.Background(), strings.NewReader(strings.Join(lines, "\n")+"\n"), pw)
		_ = pw.Close()
		close(done)
	}()
	out := map[string]map[string]any{}
	sc := bufio.NewScanner(pr)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var m map[string]any
		if err := json.Unmarshal(sc.Bytes(), &m); err != nil {
			t.Fatalf("bad output line %q: %v", sc.Text(), err)
		}
		if m["jsonrpc"] != "2.0" {
			t.Fatalf("missing jsonrpc 2.0: %v", m)
		}
		id, _ := json.Marshal(m["id"])
		out[string(id)] = m
	}
	<-done
	return out
}

func newTestServer(t *testing.T) *Server {
	t.Helper()
	s, err := NewServer(fakeCaller{}, nil)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestInitializeNegotiatesVersion(t *testing.T) {
	out := run(t, newTestServer(t),
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","clientInfo":{"name":"test"}}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","id":2,"method":"initialize","params":{"protocolVersion":"1999-01-01"}}`,
		`{"jsonrpc":"2.0","id":3,"method":"ping"}`,
	)
	if len(out) != 3 {
		t.Fatalf("expected 3 responses (notification gets none), got %d: %v", len(out), out)
	}
	r1 := out["1"]["result"].(map[string]any)
	if r1["protocolVersion"] != "2025-03-26" {
		t.Fatalf("expected echoed version, got %v", r1["protocolVersion"])
	}
	if r1["serverInfo"].(map[string]any)["name"] != "openchrome" {
		t.Fatalf("bad serverInfo %v", r1["serverInfo"])
	}
	if out["2"]["result"].(map[string]any)["protocolVersion"] != SupportedProtocolVersions[0] {
		t.Fatalf("unsupported version should fall back to latest")
	}
}

func TestToolsListAndCall(t *testing.T) {
	s := newTestServer(t)
	nav := s.tools["navigate"]
	nav.TimeoutMs = 50
	s.tools["navigate"] = nav
	out := run(t, s,
		`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"tabs_context","arguments":{"createIfEmpty":true}}}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_page_text"}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"does_not_exist"}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"navigate","arguments":{"url":"x"}}}`,
		`{"jsonrpc":"2.0","id":"abc","method":"bogus/method"}`,
		`not json`,
	)
	tools := out["1"]["result"].(map[string]any)["tools"].([]any)
	names := map[string]bool{}
	for _, tool := range tools {
		tm := tool.(map[string]any)
		names[tm["name"].(string)] = true
		if _, ok := tm["inputSchema"].(map[string]any); !ok {
			t.Fatalf("tool %v missing inputSchema", tm["name"])
		}
		if _, leaked := tm["timeoutMs"]; leaked {
			t.Fatalf("internal field timeoutMs leaked into tools/list")
		}
	}
	for _, want := range []string{"tabs_context", "navigate", "get_page_text"} {
		if !names[want] {
			t.Fatalf("tools/list missing %s", want)
		}
	}

	text := func(id string) (string, bool) {
		r := out[id]["result"].(map[string]any)
		c := r["content"].([]any)[0].(map[string]any)
		isErr, _ := r["isError"].(bool)
		return c["text"].(string), isErr
	}
	if txt, isErr := text("2"); txt != `tabs:{"createIfEmpty":true}` || isErr {
		t.Fatalf("tabs_context result %q %v", txt, isErr)
	}
	if txt, isErr := text("3"); !isErr || !strings.HasPrefix(txt, "[browser_not_connected]") {
		t.Fatalf("expected browser_not_connected tool error, got %q", txt)
	}
	if out["4"]["error"] == nil {
		t.Fatal("unknown tool should be a JSON-RPC error")
	}
	if txt, isErr := text("5"); !isErr || !strings.HasPrefix(txt, "[timeout]") {
		t.Fatalf("expected timeout, got %q", txt)
	}
	if code := out[`"abc"`]["error"].(map[string]any)["code"].(float64); code != codeMethodNotFound {
		t.Fatalf("expected method not found, got %v", code)
	}
	if out["null"]["error"].(map[string]any)["code"].(float64) != codeParseError {
		t.Fatal("expected parse error for invalid JSON")
	}
}
