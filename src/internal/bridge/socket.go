// Package bridge connects MCP server processes to the native host over a
// local Unix domain socket (supported on Linux, macOS and Windows 10+).
//
// Each native host listens on <RuntimeDir>/host-<pid>.sock. Clients connect
// to the most recently started live host.
package bridge

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"openchrome/internal/config"
	"openchrome/internal/protocol"
)

const socketPrefix = "host-"
const socketSuffix = ".sock"

// SocketPath returns the socket path for the host with the given pid.
func SocketPath(pid int) string {
	return filepath.Join(config.RuntimeDir(), fmt.Sprintf("%s%d%s", socketPrefix, pid, socketSuffix))
}

// HostSockets lists candidate host sockets, newest first.
func HostSockets() ([]string, error) {
	dir := config.RuntimeDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, err
	}
	type cand struct {
		path string
		mod  time.Time
	}
	var cands []cand
	for _, e := range entries {
		name := e.Name()
		if !strings.HasPrefix(name, socketPrefix) || !strings.HasSuffix(name, socketSuffix) {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		cands = append(cands, cand{filepath.Join(dir, name), info.ModTime()})
	}
	sort.Slice(cands, func(i, j int) bool { return cands[i].mod.After(cands[j].mod) })
	paths := make([]string, len(cands))
	for i, c := range cands {
		paths[i] = c.path
	}
	return paths, nil
}

// RemoveStaleSockets deletes sockets nobody is listening on.
func RemoveStaleSockets() {
	paths, _ := HostSockets()
	for _, p := range paths {
		conn, err := net.DialTimeout("unix", p, 300*time.Millisecond)
		if err != nil {
			_ = os.Remove(p)
			continue
		}
		_ = conn.Close()
	}
}

// Conn is a newline-delimited JSON connection.
type Conn struct {
	raw  net.Conn
	r    *bufio.Reader
	mu   sync.Mutex
	enc  *json.Encoder
	once sync.Once
}

func NewConn(raw net.Conn) *Conn {
	return &Conn{raw: raw, r: bufio.NewReaderSize(raw, 64*1024), enc: json.NewEncoder(raw)}
}

// Send writes one message.
func (c *Conn) Send(m *protocol.Message) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.enc.Encode(m)
}

// Receive reads one message. Lines can be large (screenshots).
func (c *Conn) Receive() (*protocol.Message, error) {
	line, err := c.r.ReadBytes('\n')
	if err != nil {
		return nil, err
	}
	var m protocol.Message
	if err := json.Unmarshal(line, &m); err != nil {
		return nil, fmt.Errorf("bad bridge message: %w", err)
	}
	return &m, nil
}

func (c *Conn) Close() error {
	var err error
	c.once.Do(func() { err = c.raw.Close() })
	return err
}
