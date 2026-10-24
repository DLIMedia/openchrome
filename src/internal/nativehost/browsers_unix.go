//go:build !windows

package nativehost

import (
	"os"
	"path/filepath"
	"runtime"
)

// KnownBrowsers lists Chromium-based browsers and their per-user manifest dirs.
func KnownBrowsers() []Browser {
	home, _ := os.UserHomeDir()
	type entry struct{ name, linux, mac string }
	entries := []entry{
		{"chrome", ".config/google-chrome", "Library/Application Support/Google/Chrome"},
		{"chrome-beta", ".config/google-chrome-beta", "Library/Application Support/Google/Chrome Beta"},
		{"chromium", ".config/chromium", "Library/Application Support/Chromium"},
		{"edge", ".config/microsoft-edge", "Library/Application Support/Microsoft Edge"},
		{"brave", ".config/BraveSoftware/Brave-Browser", "Library/Application Support/BraveSoftware/Brave-Browser"},
		{"vivaldi", ".config/vivaldi", "Library/Application Support/Vivaldi"},
		{"arc", "", "Library/Application Support/Arc/User Data"},
	}
	var out []Browser
	for _, e := range entries {
		rel := e.linux
		if runtime.GOOS == "darwin" {
			rel = e.mac
		}
		if rel == "" {
			continue
		}
		base := filepath.Join(home, rel)
		out = append(out, Browser{Name: e.name, ManifestDir: filepath.Join(base, "NativeMessagingHosts"), Detected: dirExists(base)})
	}
	return out
}

func registerManifest(string, string) error { return nil }
func unregisterManifest(string) error       { return nil }
