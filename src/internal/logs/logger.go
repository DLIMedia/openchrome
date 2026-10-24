// Package logs writes OpenChrome diagnostics to rotating files.
//
// Both the MCP server and the native host use stdout as a protocol channel,
// so all logging goes to files (and optionally stderr).
package logs

import (
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"time"

	"openchrome/internal/config"
)

const maxLogSize = 5 << 20

// Open returns a logger writing to <LogDir>/<name>.log. If the file cannot be
// opened it falls back to stderr. OPENCHROME_LOG_STDERR=1 mirrors to stderr.
func Open(name string) *log.Logger {
	prefix := fmt.Sprintf("%s[%d] ", name, os.Getpid())
	var writers []io.Writer
	dir := config.LogDir()
	if err := os.MkdirAll(dir, 0o700); err == nil {
		path := filepath.Join(dir, name+".log")
		rotate(path)
		if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
			writers = append(writers, f)
		}
	}
	if len(writers) == 0 || os.Getenv("OPENCHROME_LOG_STDERR") == "1" {
		writers = append(writers, os.Stderr)
	}
	return log.New(io.MultiWriter(writers...), prefix, log.LstdFlags|log.Lmicroseconds)
}

// Path returns the log file path for name.
func Path(name string) string {
	return filepath.Join(config.LogDir(), name+".log")
}

func rotate(path string) {
	info, err := os.Stat(path)
	if err != nil || info.Size() < maxLogSize {
		return
	}
	_ = os.Rename(path, path+"."+time.Now().Format("20060102-150405"))
}
