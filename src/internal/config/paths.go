package config

import (
	"fmt"
	"os"
	"os/user"
	"path/filepath"
	"runtime"
)

// RuntimeDir is where native hosts publish their bridge sockets.
// OPENCHROME_RUNTIME_DIR overrides it (used by tests to isolate browsers).
func RuntimeDir() string {
	if dir := os.Getenv("OPENCHROME_RUNTIME_DIR"); dir != "" {
		return dir
	}
	if runtime.GOOS == "linux" {
		if xdg := os.Getenv("XDG_RUNTIME_DIR"); xdg != "" {
			return filepath.Join(xdg, "openchrome")
		}
	}
	return filepath.Join(os.TempDir(), "openchrome-"+userTag())
}

// LogDir is where the native host and MCP server write log files.
// OPENCHROME_LOG_DIR overrides it.
func LogDir() string {
	if dir := os.Getenv("OPENCHROME_LOG_DIR"); dir != "" {
		return dir
	}
	if runtime.GOOS == "linux" {
		if state := os.Getenv("XDG_STATE_HOME"); state != "" {
			return filepath.Join(state, "openchrome", "logs")
		}
		if home, err := os.UserHomeDir(); err == nil {
			return filepath.Join(home, ".local", "state", "openchrome", "logs")
		}
	}
	if cache, err := os.UserCacheDir(); err == nil {
		return filepath.Join(cache, "openchrome", "logs")
	}
	return filepath.Join(os.TempDir(), "openchrome-logs-"+userTag())
}

// EnsurePrivateDir creates dir with owner-only permissions.
func EnsurePrivateDir(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	if runtime.GOOS == "windows" {
		return nil
	}
	info, err := os.Stat(dir)
	if err != nil {
		return err
	}
	if info.Mode().Perm()&0o077 != 0 {
		if err := os.Chmod(dir, 0o700); err != nil {
			return fmt.Errorf("%s is accessible by other users and could not be fixed: %w", dir, err)
		}
	}
	return nil
}

func userTag() string {
	if u, err := user.Current(); err == nil {
		if runtime.GOOS == "windows" {
			return sanitize(u.Username)
		}
		return u.Uid
	}
	return "default"
}

func sanitize(s string) string {
	out := []rune{}
	for _, r := range s {
		if r == '\\' || r == '/' || r == ':' || r == ' ' {
			r = '_'
		}
		out = append(out, r)
	}
	return string(out)
}
