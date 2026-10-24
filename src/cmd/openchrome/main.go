// Command openchrome is the OpenChrome CLI: MCP server, native messaging host,
// installer and diagnostics.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"openchrome/internal/bridge"
	"openchrome/internal/doctor"
	"openchrome/internal/logs"
	"openchrome/internal/mcp"
	"openchrome/internal/nativehost"
	"openchrome/internal/version"
)

const usage = `openchrome %s — bring your AI agent into your real Chrome browser

Usage:
  openchrome mcp                     Run the MCP server on stdio (configure this in OpenCode)
  openchrome install [flags]         Register the native messaging host with your browsers
  openchrome uninstall [flags]       Remove the native messaging host registration
  openchrome doctor [--json]         Diagnose the installation and browser connection
  openchrome status                  Show the live browser connection as JSON
  openchrome tools                   List the tools served over MCP
  openchrome call <tool> [json]      Call a browser tool directly (for testing)
  openchrome logs [native-host|mcp]  Print the log file path
  openchrome version                 Print the version
  openchrome native-host             Run as the native messaging host (Chrome starts this)
`

func main() {
	args := os.Args[1:]
	// Chrome launches the host as: <path> chrome-extension://<id>/ [--parent-window=N]
	for _, a := range args {
		if strings.HasPrefix(a, "chrome-extension://") {
			os.Exit(runNativeHost())
		}
	}
	if len(args) == 0 {
		fmt.Fprintf(os.Stderr, usage, version.Current)
		os.Exit(2)
	}
	switch args[0] {
	case "mcp":
		os.Exit(runMCP())
	case "native-host":
		os.Exit(runNativeHost())
	case "install":
		os.Exit(runInstall(args[1:], false))
	case "uninstall":
		os.Exit(runInstall(args[1:], true))
	case "doctor":
		os.Exit(runDoctor(args[1:]))
	case "status":
		os.Exit(runStatus())
	case "tools":
		os.Exit(runTools())
	case "call":
		os.Exit(runCall(args[1:]))
	case "logs":
		name := "native-host"
		if len(args) > 1 {
			name = args[1]
		}
		fmt.Println(logs.Path(name))
	case "version", "--version", "-v":
		fmt.Println(version.Current)
	case "help", "--help", "-h":
		fmt.Printf(usage, version.Current)
	default:
		fmt.Fprintf(os.Stderr, "openchrome: unknown command %q\n\n", args[0])
		fmt.Fprintf(os.Stderr, usage, version.Current)
		os.Exit(2)
	}
}

func signalContext() (context.Context, context.CancelFunc) {
	return signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
}

func runMCP() int {
	logger := logs.Open("mcp")
	client := bridge.NewClient("mcp-"+strconv.Itoa(os.Getpid()), "openchrome mcp")
	defer client.Close()
	server, err := mcp.NewServer(client, logger)
	if err != nil {
		logger.Printf("load schemas: %v", err)
		fmt.Fprintln(os.Stderr, "openchrome:", err)
		return 1
	}
	server.OnClientInfo = func(name, _ string) { client.SetName(name) }
	ctx, cancel := signalContext()
	defer cancel()
	logger.Printf("MCP server started (v%s)", version.Current)
	if err := server.Serve(ctx, os.Stdin, os.Stdout); err != nil {
		logger.Printf("serve: %v", err)
		return 1
	}
	logger.Printf("MCP server stopped")
	return 0
}

func runNativeHost() int {
	logger := logs.Open("native-host")
	logger.Printf("native host starting (v%s) args=%q", version.Current, os.Args[1:])
	host := nativehost.New(os.Stdin, os.Stdout, logger)
	if err := host.Run(); err != nil {
		logger.Printf("native host error: %v", err)
		return 1
	}
	return 0
}

func runInstall(args []string, uninstall bool) int {
	name := "install"
	if uninstall {
		name = "uninstall"
	}
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	browserSpec := fs.String("browser", "auto", "browsers: auto, all, or a comma list (chrome,chromium,edge,brave,vivaldi,chrome-beta,arc)")
	extIDs := fs.String("extension-id", "", "additional extension IDs to allow (comma separated)")
	manifestDir := fs.String("manifest-dir", "", "write the manifest to this directory instead of browser locations")
	binary := fs.String("binary", "", "path the browser should launch (default: this executable)")
	if err := fs.Parse(args); err != nil {
		return 2
	}

	var browsers []nativehost.Browser
	if *manifestDir != "" {
		browsers = []nativehost.Browser{{Name: "custom", ManifestDir: *manifestDir}}
	} else {
		var err error
		browsers, err = nativehost.SelectBrowsers(*browserSpec)
		if err != nil {
			fmt.Fprintln(os.Stderr, "openchrome:", err)
			return 2
		}
	}

	var results []nativehost.InstallResult
	if uninstall {
		results = nativehost.Uninstall(browsers)
	} else {
		path := *binary
		if path == "" {
			exe, err := doctor.Executable()
			if err != nil {
				fmt.Fprintln(os.Stderr, "openchrome:", err)
				return 1
			}
			path = exe
		}
		var ids []string
		if *extIDs != "" {
			ids = strings.Split(*extIDs, ",")
		}
		results = nativehost.Install(browsers, nativehost.NewManifest(path, ids))
	}
	_ = writeJSON(map[string]any{"action": name, "results": results})
	for _, r := range results {
		if r.Error != "" {
			return 1
		}
	}
	return 0
}

func runDoctor(args []string) int {
	asJSON := len(args) > 0 && args[0] == "--json"
	ctx, cancel := signalContext()
	defer cancel()
	report := doctor.Run(ctx)
	if asJSON {
		_ = writeJSON(report)
	} else {
		fmt.Printf("OpenChrome %s doctor\n\n", report.Version)
		for _, c := range report.Checks {
			mark := map[string]string{doctor.Pass: "✓", doctor.Warn: "!", doctor.Fail: "✗"}[c.Status]
			fmt.Printf(" %s %-28s %s\n", mark, c.Name, c.Detail)
			if c.Fix != "" {
				fmt.Printf("   %-28s fix: %s\n", "", c.Fix)
			}
		}
		if report.OK {
			fmt.Println("\nAll required checks passed.")
		} else {
			fmt.Println("\nSome checks failed.")
		}
	}
	if !report.OK {
		return 1
	}
	return 0
}

func runStatus() int {
	client := bridge.NewClient("status-"+strconv.Itoa(os.Getpid()), "openchrome status")
	defer client.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	st, err := client.Status(ctx)
	if err != nil {
		_ = writeJSON(map[string]any{"connected": false, "version": version.Current, "error": err.Error()})
		return 1
	}
	_ = writeJSON(map[string]any{"connected": true, "version": version.Current, "hostPid": st.HostPID, "extension": st.Extension, "clients": st.Clients})
	return 0
}

func runTools() int {
	server, err := mcp.NewServer(nil, nil)
	if err != nil {
		fmt.Fprintln(os.Stderr, "openchrome:", err)
		return 1
	}
	for _, name := range server.ToolNames() {
		fmt.Println(name)
	}
	return 0
}

func runCall(args []string) int {
	if len(args) == 0 {
		fmt.Fprintln(os.Stderr, "usage: openchrome call <tool> [json-args]")
		return 2
	}
	raw := json.RawMessage("{}")
	if len(args) > 1 {
		if !json.Valid([]byte(args[1])) {
			fmt.Fprintln(os.Stderr, "openchrome: arguments must be valid JSON")
			return 2
		}
		raw = json.RawMessage(args[1])
	}
	client := bridge.NewClient("call-"+strconv.Itoa(os.Getpid()), "openchrome call")
	defer client.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	result, err := client.CallTool(ctx, args[0], raw)
	if err != nil {
		fmt.Fprintln(os.Stderr, "openchrome:", err)
		return 1
	}
	for i := range result.Content {
		if result.Content[i].Type == "image" {
			result.Content[i].Data = fmt.Sprintf("<%d bytes base64>", len(result.Content[i].Data))
		}
	}
	_ = writeJSON(result)
	if result.IsError {
		return 1
	}
	return 0
}

func writeJSON(v any) error {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(v)
}
