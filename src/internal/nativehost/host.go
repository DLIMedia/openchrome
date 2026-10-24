// Package nativehost implements the Chrome native messaging host: a thin
// relay between the extension (stdin/stdout) and MCP server processes
// (Unix socket).
package nativehost

import (
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"strconv"
	"sync"
	"sync/atomic"

	"openchrome/internal/bridge"
	"openchrome/internal/config"
	"openchrome/internal/protocol"
	"openchrome/internal/version"
)

type route struct {
	client *socketClient
	origID string
}

type socketClient struct {
	conn *bridge.Conn
	id   string
	name string
}

// Host relays messages between the extension and socket clients.
type Host struct {
	log *log.Logger
	out *Writer
	in  io.Reader

	mu        sync.Mutex
	ext       protocol.ExtensionInfo
	clients   map[*socketClient]struct{}
	routes    map[string]route
	nextID    atomic.Uint64
	listener  net.Listener
	socket    string
	closeOnce sync.Once
}

// New creates a host reading native messages from in and writing to out.
func New(in io.Reader, out io.Writer, logger *log.Logger) *Host {
	return &Host{
		log:     logger,
		out:     NewWriter(out),
		in:      in,
		clients: map[*socketClient]struct{}{},
		routes:  map[string]route{},
		ext:     protocol.ExtensionInfo{Connected: true},
	}
}

// Run serves until the browser closes stdin.
func (h *Host) Run() error {
	dir := config.RuntimeDir()
	if err := config.EnsurePrivateDir(dir); err != nil {
		return fmt.Errorf("runtime dir: %w", err)
	}
	bridge.RemoveStaleSockets()
	h.socket = bridge.SocketPath(os.Getpid())
	_ = os.Remove(h.socket)
	ln, err := net.Listen("unix", h.socket)
	if err != nil {
		return fmt.Errorf("listen %s: %w", h.socket, err)
	}
	_ = os.Chmod(h.socket, 0o600)
	h.listener = ln
	h.log.Printf("listening on %s", h.socket)
	defer h.shutdown()

	go h.acceptLoop()
	_ = h.out.Write(&protocol.Message{Type: protocol.TypeWelcome, Version: version.Current, HostPID: os.Getpid()})

	for {
		var m protocol.Message
		if err := ReadMessage(h.in, &m); err != nil {
			if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
				h.log.Printf("browser closed the connection")
				return nil
			}
			return fmt.Errorf("read from browser: %w", err)
		}
		h.handleExtension(&m)
	}
}

func (h *Host) shutdown() {
	h.closeOnce.Do(func() {
		if h.listener != nil {
			_ = h.listener.Close()
		}
		_ = os.Remove(h.socket)
		h.mu.Lock()
		for c := range h.clients {
			_ = c.conn.Close()
		}
		h.mu.Unlock()
	})
}

func (h *Host) handleExtension(m *protocol.Message) {
	switch m.Type {
	case protocol.TypeHello:
		info := protocol.ExtensionInfo{Connected: true, Version: m.Version}
		if m.Extension != nil {
			info.ID = m.Extension.ID
			info.Browser = m.Extension.Browser
		}
		h.mu.Lock()
		h.ext = info
		h.mu.Unlock()
		h.log.Printf("extension hello: version=%s id=%s", m.Version, h.ext.ID)
	case protocol.TypeToolResponse:
		h.mu.Lock()
		r, ok := h.routes[m.ID]
		delete(h.routes, m.ID)
		h.mu.Unlock()
		if !ok {
			h.log.Printf("dropping response for unknown request %s", m.ID)
			return
		}
		m.ID = r.origID
		if err := r.client.conn.Send(m); err != nil {
			h.log.Printf("send to client %s: %v", r.client.id, err)
		}
	case protocol.TypeToolProgress:
		h.mu.Lock()
		r, ok := h.routes[m.ID]
		h.mu.Unlock()
		if ok {
			fwd := *m
			fwd.ID = r.origID
			_ = r.client.conn.Send(&fwd)
		}
	case protocol.TypeLog:
		h.log.Printf("extension %s: %s", m.Level, m.Text)
	case protocol.TypePing:
		_ = h.out.Write(&protocol.Message{Type: protocol.TypePong, ID: m.ID})
	case protocol.TypePong:
	default:
		h.log.Printf("ignoring extension message type %q", m.Type)
	}
}

func (h *Host) acceptLoop() {
	for {
		raw, err := h.listener.Accept()
		if err != nil {
			return
		}
		go h.serveClient(bridge.NewConn(raw))
	}
}

func (h *Host) serveClient(conn *bridge.Conn) {
	defer conn.Close()
	hello, err := conn.Receive()
	if err != nil || hello.Type != protocol.TypeHello {
		return
	}
	c := &socketClient{conn: conn, id: hello.ClientID, name: hello.ClientName}
	h.mu.Lock()
	h.clients[c] = struct{}{}
	ext := h.ext
	h.mu.Unlock()
	h.log.Printf("client connected: %s (%s)", c.id, c.name)
	_ = conn.Send(&protocol.Message{Type: protocol.TypeWelcome, Version: version.Current, HostPID: os.Getpid(), Extension: &ext})
	_ = h.out.Write(&protocol.Message{Type: protocol.TypeClientConnected, ClientID: c.id, ClientName: c.name})

	defer func() {
		h.mu.Lock()
		delete(h.clients, c)
		for id, r := range h.routes {
			if r.client == c {
				delete(h.routes, id)
			}
		}
		h.mu.Unlock()
		h.log.Printf("client disconnected: %s", c.id)
		_ = h.out.Write(&protocol.Message{Type: protocol.TypeClientDisconnected, ClientID: c.id})
	}()

	for {
		m, err := conn.Receive()
		if err != nil {
			return
		}
		switch m.Type {
		case protocol.TypeToolRequest:
			h.forwardTool(c, m)
		case protocol.TypeStatus:
			h.mu.Lock()
			ext := h.ext
			n := len(h.clients)
			h.mu.Unlock()
			_ = conn.Send(&protocol.Message{Type: protocol.TypeStatus, ID: m.ID, Version: version.Current, HostPID: os.Getpid(), Extension: &ext, Clients: n})
		default:
			_ = conn.Send(&protocol.Message{Type: protocol.TypeToolResponse, ID: m.ID, Error: &protocol.Error{Code: protocol.ErrInternal, Message: "unsupported message type " + m.Type}})
		}
	}
}

func (h *Host) forwardTool(c *socketClient, m *protocol.Message) {
	hostID := "h" + strconv.FormatUint(h.nextID.Add(1), 10)
	h.mu.Lock()
	h.routes[hostID] = route{client: c, origID: m.ID}
	h.mu.Unlock()
	fwd := &protocol.Message{Type: protocol.TypeToolRequest, ID: hostID, Tool: m.Tool, Args: m.Args, ClientID: c.id}
	if err := h.out.Write(fwd); err != nil {
		h.mu.Lock()
		delete(h.routes, hostID)
		h.mu.Unlock()
		code := protocol.ErrInternal
		if errors.Is(err, ErrTooLarge) {
			code = protocol.ErrInvalidArgs
		}
		_ = c.conn.Send(&protocol.Message{Type: protocol.TypeToolResponse, ID: m.ID, Error: &protocol.Error{Code: code, Message: err.Error()}})
	}
}
