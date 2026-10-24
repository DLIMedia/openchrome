//go:build windows

package nativehost

import (
	"os"
	"os/exec"
	"path/filepath"

	"openchrome/internal/version"
)

// KnownBrowsers lists Chromium-based browsers and their HKCU registry keys.
// On Windows the manifest file location is arbitrary; the registry points to it.
func KnownBrowsers() []Browser {
	local := os.Getenv("LOCALAPPDATA")
	manifestDir := filepath.Join(local, "OpenChrome")
	type entry struct{ name, key, dataDir string }
	entries := []entry{
		{"chrome", `Software\Google\Chrome\NativeMessagingHosts`, `Google\Chrome\User Data`},
		{"chromium", `Software\Chromium\NativeMessagingHosts`, `Chromium\User Data`},
		{"edge", `Software\Microsoft\Edge\NativeMessagingHosts`, `Microsoft\Edge\User Data`},
		{"brave", `Software\BraveSoftware\Brave-Browser\NativeMessagingHosts`, `BraveSoftware\Brave-Browser\User Data`},
		{"vivaldi", `Software\Vivaldi\NativeMessagingHosts`, `Vivaldi\User Data`},
	}
	var out []Browser
	for _, e := range entries {
		out = append(out, Browser{
			Name:        e.name,
			ManifestDir: manifestDir,
			RegistryKey: `HKCU\` + e.key + `\` + version.HostName,
			Detected:    dirExists(filepath.Join(local, e.dataDir)),
		})
	}
	return out
}

func registerManifest(key, manifestPath string) error {
	return exec.Command("reg", "add", key, "/ve", "/t", "REG_SZ", "/d", manifestPath, "/f").Run()
}

func unregisterManifest(key string) error {
	err := exec.Command("reg", "delete", key, "/f").Run()
	if _, ok := err.(*exec.ExitError); ok {
		return nil
	}
	return err
}
