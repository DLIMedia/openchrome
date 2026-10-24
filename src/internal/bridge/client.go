package bridge

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"openchrome/internal/protocol"
	"openchrome/internal/version"
)

// Client is used by an MCP server to reach the browser through a native host.
// It connects lazily and reconnects on the next call after a failure.
type Client struct {
	ClientID   string
	ClientName string

	mu      sync.Mutex
	conn    *Conn
	welcome *protocol.Message
	pending map[string]*call
	nextID  atomic.Uint64
}

type call struct {
	ch       chan *protocol.Message
	progress func(extend time.Duration)
}

func NewClient(clientID, clientName string) *Client {
	return &Client{ClientID: clientID, ClientName: clientName, pending: map[string]*call{}}
}

// SetName updates the client name sent on the next connection.
func (c *Client) SetName(name string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ClientName = name
}

// NotConnectedError explains how to fix a missing browser connection.
func NotConnectedError(detail string) *protocol.Error {
	msg := "OpenChrome cannot reach Chrome. Make sure Chrome is running with the OpenChrome extension installed and enabled, " +
		"and that the native host is registered (`openchrome install`). Run `openchrome doctor` for details."
	if detail != "" {
		msg += " (" + detail + ")"
	}
	return &protocol.Error{Code: protocol.ErrBrowserNotConnected, Message: msg}
}

func (c *Client) ensureConn() (*Conn, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.conn != nil {
		return c.conn, nil
	}
	paths, err := HostSockets()
	if err != nil {
		return nil, NotConnectedError(err.Error())
	}
	if len(paths) == 0 {
		return nil, NotConnectedError("no native host is running")
	}
	var lastErr error
	for _, p := range paths {
		raw, err := net.DialTimeout("unix", p, time.Second)
		if err != nil {
			lastErr = err
			continue
		}
		conn := NewConn(raw)
		if err := conn.Send(&protocol.Message{Type: protocol.TypeHello, ClientID: c.ClientID, ClientName: c.clientNameLocked(), Version: version.Current}); err != nil {
			_ = conn.Close()
			lastErr = err
			continue
		}
		_ = raw.SetReadDeadline(time.Now().Add(3 * time.Second))
		welcome, err := conn.Receive()
		_ = raw.SetReadDeadline(time.Time{})
		if err != nil || welcome.Type != protocol.TypeWelcome {
			_ = conn.Close()
			lastErr = fmt.Errorf("handshake failed: %v", err)
			continue
		}
		c.conn = conn
		c.welcome = welcome
		go c.readLoop(conn)
		return conn, nil
	}
	return nil, NotConnectedError(fmt.Sprint(lastErr))
}

func (c *Client) clientNameLocked() string { return c.ClientName }

func (c *Client) readLoop(conn *Conn) {
	for {
		m, err := conn.Receive()
		if err != nil {
			c.drop(conn)
			return
		}
		if m.ID == "" {
			continue
		}
		c.mu.Lock()
		pc := c.pending[m.ID]
		if m.Type != protocol.TypeToolProgress {
			delete(c.pending, m.ID)
		}
		c.mu.Unlock()
		if pc == nil {
			continue
		}
		if m.Type == protocol.TypeToolProgress {
			if pc.progress != nil && m.ExtendMs > 0 {
				pc.progress(time.Duration(m.ExtendMs) * time.Millisecond)
			}
			continue
		}
		pc.ch <- m
	}
}

func (c *Client) drop(conn *Conn) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.conn != conn {
		return
	}
	_ = conn.Close()
	c.conn = nil
	c.welcome = nil
	for id, pc := range c.pending {
		pc.ch <- &protocol.Message{Type: protocol.TypeToolResponse, ID: id, Error: NotConnectedError("connection to native host lost")}
		delete(c.pending, id)
	}
}

func (c *Client) roundTrip(ctx context.Context, m *protocol.Message, progress func(time.Duration)) (*protocol.Message, error) {
	conn, err := c.ensureConn()
	if err != nil {
		return nil, err
	}
	m.ID = strconv.FormatUint(c.nextID.Add(1), 10)
	ch := make(chan *protocol.Message, 1)
	c.mu.Lock()
	c.pending[m.ID] = &call{ch: ch, progress: progress}
	c.mu.Unlock()
	if err := conn.Send(m); err != nil {
		c.drop(conn)
		return nil, NotConnectedError(err.Error())
	}
	select {
	case resp := <-ch:
		return resp, nil
	case <-ctx.Done():
		c.mu.Lock()
		delete(c.pending, m.ID)
		c.mu.Unlock()
		return nil, &protocol.Error{Code: protocol.ErrTimeout, Message: "the browser did not respond in time"}
	}
}

// CallTool executes a browser tool and returns its result.
func (c *Client) CallTool(ctx context.Context, tool string, args json.RawMessage) (*protocol.ToolResult, error) {
	return c.CallToolWithProgress(ctx, tool, args, nil)
}

// CallToolWithProgress is CallTool with a callback for tool_progress messages,
// which ask the caller to extend its deadline (for example during a prompt).
func (c *Client) CallToolWithProgress(ctx context.Context, tool string, args json.RawMessage, progress func(time.Duration)) (*protocol.ToolResult, error) {
	resp, err := c.roundTrip(ctx, &protocol.Message{Type: protocol.TypeToolRequest, Tool: tool, Args: args, ClientID: c.ClientID}, progress)
	if err != nil {
		return nil, err
	}
	if resp.Error != nil {
		return nil, resp.Error
	}
	if resp.Result == nil {
		return nil, &protocol.Error{Code: protocol.ErrInternal, Message: "empty tool response"}
	}
	return resp.Result, nil
}

// Status asks the native host for its current state.
func (c *Client) Status(ctx context.Context) (*protocol.Message, error) {
	resp, err := c.roundTrip(ctx, &protocol.Message{Type: protocol.TypeStatus}, nil)
	if err != nil {
		return nil, err
	}
	if resp.Error != nil {
		return nil, resp.Error
	}
	return resp, nil
}

// Close disconnects from the host.
func (c *Client) Close() {
	c.mu.Lock()
	conn := c.conn
	c.mu.Unlock()
	if conn != nil {
		c.drop(conn)
	}
}
