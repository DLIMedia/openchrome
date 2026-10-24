package nativehost

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"openchrome/internal/bridge"
	"openchrome/internal/protocol"
	"openchrome/internal/version"
)

func TestFramingRoundTrip(t *testing.T) {
	var buf bytes.Buffer
	w := NewWriter(&buf)
	in := protocol.Message{Type: protocol.TypeToolRequest, ID: "1", Tool: "navigate", Args: json.RawMessage(`{"url":"https://example.com"}`)}
	if err := w.Write(&in); err != nil {
		t.Fatal(err)
	}
	if got := buf.Bytes()[:4]; int(got[0])|int(got[1])<<8 != buf.Len()-4 {
		t.Fatalf("length prefix %v does not match payload %d", got, buf.Len()-4)
	}
	var out protocol.Message
	if err := ReadMessage(&buf, &out); err != nil {
		t.Fatal(err)
	}
	if out.Tool != "navigate" || string(out.Args) != `{"url":"https://example.com"}` {
		t.Fatalf("round trip mismatch: %+v", out)
	}
}

func TestFramingRejectsOversizedOutgoing(t *testing.T) {
	w := NewWriter(io.Discard)
	err := w.Write(map[string]string{"x": strings.Repeat("a", MaxOutgoing)})
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("expected ErrTooLarge, got %v", err)
	}
}

func TestFramingRejectsOversizedIncoming(t *testing.T) {
	header := []byte{0xff, 0xff, 0xff, 0x7f}
	var v any
	if err := ReadMessage(bytes.NewReader(header), &v); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("expected ErrTooLarge, got %v", err)
	}
}

// fakeExtension answers tool requests the host forwards to "Chrome".
func fakeExtension(t *testing.T, fromHost io.Reader, toHost *Writer) {
	t.Helper()
	go func() {
		_ = toHost.Write(&protocol.Message{Type: protocol.TypeHello, Version: version.Current, Extension: &protocol.ExtensionInfo{ID: "testext", Browser: "test"}})
	}()
	go func() {
		for {
			var m protocol.Message
			if err := ReadMessage(fromHost, &m); err != nil {
				return
			}
			if m.Type != protocol.TypeToolRequest {
				continue
			}
			resp := &protocol.Message{Type: protocol.TypeToolResponse, ID: m.ID}
			switch m.Tool {
			case "echo":
				resp.Result = protocol.TextResult("echo:"+string(m.Args)+":"+m.ClientID, false)
			case "prompt":
				_ = toHost.Write(&protocol.Message{Type: protocol.TypeToolProgress, ID: m.ID, ExtendMs: 1234})
				time.Sleep(50 * time.Millisecond)
				resp.Result = protocol.TextResult("answered", false)
			case "slow":
				time.Sleep(200 * time.Millisecond)
				resp.Result = protocol.TextResult("slow", false)
			default:
				resp.Error = &protocol.Error{Code: "unknown_tool", Message: m.Tool}
			}
			_ = toHost.Write(resp)
		}
	}()
}

func TestHostRelaysBetweenSocketAndExtension(t *testing.T) {
	dir, err := os.MkdirTemp("", "ochost")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	t.Setenv("OPENCHROME_RUNTIME_DIR", dir)

	hostIn, extOut := io.Pipe()
	extIn, hostOut := io.Pipe()
	host := New(hostIn, hostOut, log.New(io.Discard, "", 0))
	done := make(chan error, 1)
	go func() { done <- host.Run() }()
	fakeExtension(t, extIn, NewWriter(extOut))

	deadline := time.Now().Add(2 * time.Second)
	for {
		if paths, _ := bridge.HostSockets(); len(paths) == 1 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("host socket never appeared")
		}
		time.Sleep(10 * time.Millisecond)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	c1 := bridge.NewClient("client-1", "test")
	c2 := bridge.NewClient("client-2", "test")
	defer c1.Close()
	defer c2.Close()

	// Concurrent calls from two clients must be routed back correctly.
	type res struct {
		text string
		err  error
	}
	slowc := make(chan res, 1)
	go func() {
		r, err := c1.CallTool(ctx, "slow", json.RawMessage(`{}`))
		if err != nil {
			slowc <- res{err: err}
			return
		}
		slowc <- res{text: r.Content[0].Text}
	}()
	r, err := c2.CallTool(ctx, "echo", json.RawMessage(`{"a":1}`))
	if err != nil {
		t.Fatal(err)
	}
	if got := r.Content[0].Text; got != `echo:{"a":1}:client-2` {
		t.Fatalf("unexpected echo %q", got)
	}
	if s := <-slowc; s.err != nil || s.text != "slow" {
		t.Fatalf("slow call: %+v", s)
	}

	_, err = c1.CallTool(ctx, "nope", nil)
	var perr *protocol.Error
	if !errors.As(err, &perr) || perr.Code != "unknown_tool" {
		t.Fatalf("expected unknown_tool error, got %v", err)
	}

	var extended time.Duration
	pr, err := c1.CallToolWithProgress(ctx, "prompt", nil, func(d time.Duration) { extended = d })
	if err != nil || pr.Content[0].Text != "answered" || extended != 1234*time.Millisecond {
		t.Fatalf("progress call: %v %+v extended=%v", err, pr, extended)
	}

	st, err := c1.Status(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if st.Extension == nil || st.Extension.ID != "testext" || st.Clients != 2 {
		t.Fatalf("unexpected status %+v ext=%+v", st, st.Extension)
	}

	// Browser closes the port: host exits and removes its socket.
	_ = extOut.Close()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("host did not exit after stdin closed")
	}
	if paths, _ := bridge.HostSockets(); len(paths) != 0 {
		t.Fatalf("socket not cleaned up: %v", paths)
	}
	_, err = c1.CallTool(ctx, "echo", nil)
	if !errors.As(err, &perr) || perr.Code != protocol.ErrBrowserNotConnected {
		t.Fatalf("expected browser_not_connected after host exit, got %v", err)
	}
}

func TestManifestIncludesDevAndExtraIDs(t *testing.T) {
	m := NewManifest("/opt/openchrome", []string{"zzz", " ", version.DevExtensionID, "aaa"})
	want := []string{
		"chrome-extension://" + version.DevExtensionID + "/",
		"chrome-extension://aaa/",
		"chrome-extension://zzz/",
	}
	if strings.Join(m.AllowedOrigins, ",") != strings.Join(want, ",") {
		t.Fatalf("origins = %v, want %v", m.AllowedOrigins, want)
	}
	if m.Name != version.HostName || m.Type != "stdio" || m.Path != "/opt/openchrome" {
		t.Fatalf("bad manifest %+v", m)
	}

	dir := t.TempDir()
	path, err := WriteManifest(dir, m)
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(path) != version.HostName+".json" {
		t.Fatalf("unexpected manifest file %s", path)
	}
	back, err := ReadManifest(dir)
	if err != nil || back.Path != m.Path {
		t.Fatalf("read back failed: %v %+v", err, back)
	}
}

func TestSelectBrowsers(t *testing.T) {
	bs, err := SelectBrowsers("chrome,chromium")
	if err != nil || len(bs) != 2 || bs[0].Name != "chrome" || bs[1].Name != "chromium" {
		t.Fatalf("SelectBrowsers = %+v, %v", bs, err)
	}
	if _, err := SelectBrowsers("netscape"); err == nil {
		t.Fatal("expected error for unknown browser")
	}
	auto, _ := SelectBrowsers("auto")
	hasChrome := false
	for _, b := range auto {
		if b.Name == "chrome" {
			hasChrome = true
		}
	}
	if !hasChrome {
		t.Fatal("auto selection must always include chrome")
	}
}
