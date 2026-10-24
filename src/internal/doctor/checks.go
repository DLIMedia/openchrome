// Package doctor diagnoses an OpenChrome installation.
package doctor

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"openchrome/internal/bridge"
	"openchrome/internal/config"
	"openchrome/internal/logs"
	"openchrome/internal/nativehost"
	"openchrome/internal/version"
)

// Status values for a check.
const (
	Pass = "pass"
	Warn = "warn"
	Fail = "fail"
)

// Check is one diagnostic result.
type Check struct {
	Name   string `json:"name"`
	Status string `json:"status"`
	Detail string `json:"detail"`
	Fix    string `json:"fix,omitempty"`
}

// Report is the full doctor output.
type Report struct {
	OK      bool    `json:"ok"`
	Version string  `json:"version"`
	Checks  []Check `json:"checks"`
}

// Run executes all checks.
func Run(ctx context.Context) Report {
	var checks []Check
	exe, exeErr := Executable()
	if exeErr != nil {
		checks = append(checks, Check{Name: "binary", Status: Fail, Detail: exeErr.Error()})
	} else {
		checks = append(checks, Check{Name: "binary", Status: Pass, Detail: exe})
	}
	checks = append(checks, manifestChecks(exe)...)
	checks = append(checks, connectionChecks(ctx)...)
	checks = append(checks, Check{Name: "logs", Status: Pass, Detail: fmt.Sprintf("%s, %s", logs.Path("native-host"), logs.Path("mcp"))})

	ok := true
	for _, c := range checks {
		if c.Status == Fail {
			ok = false
		}
	}
	return Report{OK: ok, Version: version.Current, Checks: checks}
}

// Executable returns the resolved path of the running binary.
func Executable() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return exe, nil
}

func manifestChecks(exe string) []Check {
	var checks []Check
	found := 0
	for _, b := range nativehost.KnownBrowsers() {
		m, err := nativehost.ReadManifest(b.ManifestDir)
		name := "native_host:" + b.Name
		if err != nil {
			if b.Detected {
				checks = append(checks, Check{Name: name, Status: Warn, Detail: "browser detected but native host not registered", Fix: "openchrome install --browser " + b.Name})
			}
			continue
		}
		found++
		var problems []string
		if _, err := os.Stat(m.Path); err != nil {
			problems = append(problems, "manifest points to missing binary "+m.Path)
		} else if exe != "" && m.Path != exe {
			problems = append(problems, fmt.Sprintf("manifest points to %s, not this binary (%s)", m.Path, exe))
		}
		devOrigin := "chrome-extension://" + version.DevExtensionID + "/"
		hasDev := false
		for _, o := range m.AllowedOrigins {
			if o == devOrigin {
				hasDev = true
			}
		}
		if !hasDev {
			problems = append(problems, "dev extension ID not in allowed_origins")
		}
		if len(problems) > 0 {
			checks = append(checks, Check{Name: name, Status: Warn, Detail: strings.Join(problems, "; "), Fix: "openchrome install --browser " + b.Name})
		} else {
			checks = append(checks, Check{Name: name, Status: Pass, Detail: filepath.Join(b.ManifestDir, nativehost.ManifestFileName())})
		}
	}
	if found == 0 {
		checks = append(checks, Check{Name: "native_host", Status: Fail, Detail: "no browser has the OpenChrome native host registered", Fix: "openchrome install"})
	}
	return checks
}

func connectionChecks(ctx context.Context) []Check {
	dir := config.RuntimeDir()
	sockets, err := bridge.HostSockets()
	if err != nil || len(sockets) == 0 {
		return []Check{{
			Name:   "extension_connection",
			Status: Fail,
			Detail: "no native host is running in " + dir + ". Chrome starts it when the OpenChrome extension connects.",
			Fix:    "Open Chrome, make sure the OpenChrome extension is installed and enabled, then rerun doctor.",
		}}
	}
	client := bridge.NewClient("doctor", "openchrome doctor")
	defer client.Close()
	cctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	st, err := client.Status(cctx)
	if err != nil {
		return []Check{{Name: "extension_connection", Status: Fail, Detail: err.Error(), Fix: "Reload the extension at chrome://extensions and rerun doctor."}}
	}
	detail := fmt.Sprintf("native host pid %d", st.HostPID)
	if st.Extension != nil {
		detail += fmt.Sprintf(", extension %s v%s", st.Extension.ID, st.Extension.Version)
		if st.Extension.Browser != "" {
			detail += " in " + st.Extension.Browser
		}
	}
	checks := []Check{{Name: "extension_connection", Status: Pass, Detail: detail}}
	if st.Extension != nil && st.Extension.Version != "" && st.Extension.Version != version.Current {
		checks = append(checks, Check{Name: "version_match", Status: Warn, Detail: fmt.Sprintf("extension v%s, CLI v%s", st.Extension.Version, version.Current), Fix: "Update the extension or the CLI so versions match."})
	}
	return checks
}
