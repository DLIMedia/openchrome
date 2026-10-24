package nativehost

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"openchrome/internal/version"
)

// Manifest is the native messaging host manifest read by the browser.
type Manifest struct {
	Name           string   `json:"name"`
	Description    string   `json:"description"`
	Path           string   `json:"path"`
	Type           string   `json:"type"`
	AllowedOrigins []string `json:"allowed_origins"`
}

// Browser describes where a Chromium-based browser looks for host manifests.
type Browser struct {
	Name string
	// ManifestDir is the per-user manifest directory (Linux/macOS) or the
	// directory the manifest file is written to (Windows).
	ManifestDir string
	// RegistryKey is the HKCU key that points at the manifest (Windows only).
	RegistryKey string
	// Detected reports whether the browser appears to be installed.
	Detected bool
}

// NewManifest builds the manifest for binaryPath and the given extension IDs.
func NewManifest(binaryPath string, extensionIDs []string) Manifest {
	ids := uniqueIDs(append([]string{version.DevExtensionID}, extensionIDs...))
	origins := make([]string, len(ids))
	for i, id := range ids {
		origins[i] = "chrome-extension://" + id + "/"
	}
	return Manifest{
		Name:           version.HostName,
		Description:    "OpenChrome native messaging host",
		Path:           binaryPath,
		Type:           "stdio",
		AllowedOrigins: origins,
	}
}

func uniqueIDs(ids []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	sort.Strings(out[1:])
	return out
}

// ManifestFileName is the manifest file name inside a manifest directory.
func ManifestFileName() string { return version.HostName + ".json" }

// WriteManifest writes m into dir.
func WriteManifest(dir string, m Manifest) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	data, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return "", err
	}
	path := filepath.Join(dir, ManifestFileName())
	if err := os.WriteFile(path, append(data, '\n'), 0o644); err != nil {
		return "", err
	}
	return path, nil
}

// ReadManifest reads the manifest installed in dir, if any.
func ReadManifest(dir string) (*Manifest, error) {
	data, err := os.ReadFile(filepath.Join(dir, ManifestFileName()))
	if err != nil {
		return nil, err
	}
	var m Manifest
	if err := json.Unmarshal(data, &m); err != nil {
		return nil, err
	}
	return &m, nil
}

// SelectBrowsers resolves a comma-separated browser list. "auto" picks every
// detected browser and always includes Chrome.
func SelectBrowsers(spec string) ([]Browser, error) {
	all := KnownBrowsers()
	if spec == "" || spec == "auto" {
		var out []Browser
		for _, b := range all {
			if b.Detected || b.Name == "chrome" {
				out = append(out, b)
			}
		}
		return out, nil
	}
	if spec == "all" {
		return all, nil
	}
	byName := map[string]Browser{}
	for _, b := range all {
		byName[b.Name] = b
	}
	var out []Browser
	for _, name := range strings.Split(spec, ",") {
		name = strings.TrimSpace(name)
		b, ok := byName[name]
		if !ok {
			return nil, fmt.Errorf("unknown browser %q (known: %s)", name, browserNames(all))
		}
		out = append(out, b)
	}
	return out, nil
}

func browserNames(bs []Browser) string {
	names := make([]string, len(bs))
	for i, b := range bs {
		names[i] = b.Name
	}
	return strings.Join(names, ", ")
}

// InstallResult reports what was written for one browser.
type InstallResult struct {
	Browser      string `json:"browser"`
	ManifestPath string `json:"manifestPath"`
	RegistryKey  string `json:"registryKey,omitempty"`
	Error        string `json:"error,omitempty"`
}

// Install registers the host for each browser.
func Install(browsers []Browser, m Manifest) []InstallResult {
	var results []InstallResult
	for _, b := range browsers {
		r := InstallResult{Browser: b.Name, RegistryKey: b.RegistryKey}
		path, err := WriteManifest(b.ManifestDir, m)
		r.ManifestPath = path
		if err == nil && b.RegistryKey != "" {
			err = registerManifest(b.RegistryKey, path)
		}
		if err != nil {
			r.Error = err.Error()
		}
		results = append(results, r)
	}
	return results
}

// Uninstall removes the host registration for each browser.
func Uninstall(browsers []Browser) []InstallResult {
	var results []InstallResult
	for _, b := range browsers {
		path := filepath.Join(b.ManifestDir, ManifestFileName())
		r := InstallResult{Browser: b.Name, ManifestPath: path, RegistryKey: b.RegistryKey}
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			r.Error = err.Error()
		}
		if b.RegistryKey != "" {
			if err := unregisterManifest(b.RegistryKey); err != nil && r.Error == "" {
				r.Error = err.Error()
			}
		}
		results = append(results, r)
	}
	return results
}

func dirExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}
