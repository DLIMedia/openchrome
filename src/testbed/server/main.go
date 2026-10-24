// Command server serves the OpenChrome testbed pages and test API.
//
// The same server answers on http://localhost:8700 and http://127.0.0.1:8700,
// which browsers treat as two different origins and sites.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func main() {
	port := flag.Int("port", 8700, "port to listen on (loopback only)")
	root := flag.String("root", "testbed/pages", "directory with static testbed pages")
	spa := flag.String("spa", "testbed/spa/dist", "directory with the built React SPA")
	quiet := flag.Bool("quiet", false, "disable request logging")
	flag.Parse()

	handler := newHandler(*root, *spa)
	if !*quiet {
		handler = logRequests(handler)
	}

	addrs := []string{fmt.Sprintf("127.0.0.1:%d", *port), fmt.Sprintf("[::1]:%d", *port)}
	var listeners []net.Listener
	for _, addr := range addrs {
		ln, err := net.Listen("tcp", addr)
		if err != nil {
			log.Printf("testbed: skip %s: %v", addr, err)
			continue
		}
		listeners = append(listeners, ln)
	}
	if len(listeners) == 0 {
		log.Fatal("testbed: could not listen on any loopback address")
	}

	log.Printf("testbed: serving %s on http://localhost:%d and http://127.0.0.1:%d", *root, *port, *port)
	errc := make(chan error, len(listeners))
	for _, ln := range listeners {
		go func(ln net.Listener) { errc <- http.Serve(ln, handler) }(ln)
	}
	log.Fatal(<-errc)
}

func newHandler(root, spa string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/echo", handleEcho)
	mux.HandleFunc("/api/slow", handleSlow)
	mux.HandleFunc("/api/status/", handleStatus)
	mux.HandleFunc("/api/upload", handleUpload)
	mux.HandleFunc("/api/redirect", handleRedirect)
	mux.HandleFunc("/api/login", handleLogin)
	mux.HandleFunc("/api/logout", handleLogout)
	mux.HandleFunc("/api/me", handleMe)
	mux.HandleFunc("/api/cors-fail", handleCORSFail)
	mux.HandleFunc("/api/items", handleItems)
	mux.Handle("/spa/", spaHandler(spa))
	mux.Handle("/", noCache(http.FileServer(http.Dir(root))))
	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// allowCORS lets pages on the sibling origin call the API.
func allowCORS(w http.ResponseWriter, r *http.Request) {
	if origin := r.Header.Get("Origin"); origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	}
}

func handleEcho(w http.ResponseWriter, r *http.Request) {
	allowCORS(w, r)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	headers := map[string]string{}
	for k, v := range r.Header {
		headers[k] = strings.Join(v, ", ")
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"method":  r.Method,
		"path":    r.URL.Path,
		"query":   r.URL.Query(),
		"headers": headers,
		"body":    string(body),
	})
}

func handleSlow(w http.ResponseWriter, r *http.Request) {
	allowCORS(w, r)
	ms, _ := strconv.Atoi(r.URL.Query().Get("ms"))
	if ms <= 0 {
		ms = 1000
	}
	if ms > 30000 {
		ms = 30000
	}
	select {
	case <-time.After(time.Duration(ms) * time.Millisecond):
	case <-r.Context().Done():
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"delayedMs": ms})
}

func handleStatus(w http.ResponseWriter, r *http.Request) {
	allowCORS(w, r)
	code, err := strconv.Atoi(strings.TrimPrefix(r.URL.Path, "/api/status/"))
	if err != nil || code < 200 || code > 599 {
		code = http.StatusBadRequest
	}
	writeJSON(w, code, map[string]any{"status": code})
}

func handleUpload(w http.ResponseWriter, r *http.Request) {
	allowCORS(w, r)
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "POST required"})
		return
	}
	if err := r.ParseMultipartForm(64 << 20); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}
	type fileInfo struct {
		Field  string `json:"field"`
		Name   string `json:"name"`
		Size   int64  `json:"size"`
		SHA256 string `json:"sha256"`
	}
	files := []fileInfo{}
	for field, headers := range r.MultipartForm.File {
		for _, fh := range headers {
			f, err := fh.Open()
			if err != nil {
				continue
			}
			h := sha256.New()
			n, _ := io.Copy(h, f)
			_ = f.Close()
			files = append(files, fileInfo{Field: field, Name: fh.Filename, Size: n, SHA256: hex.EncodeToString(h.Sum(nil))})
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"files": files})
}

func handleRedirect(w http.ResponseWriter, r *http.Request) {
	to := r.URL.Query().Get("to")
	if to == "" || !strings.HasPrefix(to, "/") || strings.HasPrefix(to, "//") {
		to = "/"
	}
	http.Redirect(w, r, to, http.StatusFound)
}

const sessionCookie = "tb_session"

func handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Redirect(w, r, "/auth.html", http.StatusFound)
		return
	}
	_ = r.ParseForm()
	user := strings.TrimSpace(r.FormValue("username"))
	if user == "" || r.FormValue("password") == "" {
		http.Redirect(w, r, "/auth.html?error=missing", http.StatusFound)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: url.QueryEscape(user), Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode})
	http.Redirect(w, r, "/auth.html", http.StatusFound)
}

func handleLogout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1})
	if r.Header.Get("Accept") == "application/json" {
		writeJSON(w, http.StatusOK, map[string]any{"loggedIn": false})
		return
	}
	http.Redirect(w, r, "/auth.html", http.StatusFound)
}

func handleMe(w http.ResponseWriter, r *http.Request) {
	c, err := r.Cookie(sessionCookie)
	if err != nil || c.Value == "" {
		writeJSON(w, http.StatusOK, map[string]any{"loggedIn": false})
		return
	}
	user, _ := url.QueryUnescape(c.Value)
	writeJSON(w, http.StatusOK, map[string]any{"loggedIn": true, "user": user})
}

// handleCORSFail deliberately omits CORS headers.
func handleCORSFail(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"cors":false}`))
}

var departments = []string{"Engineering", "Sales", "Support", "Finance", "Operations"}

func handleItems(w http.ResponseWriter, r *http.Request) {
	allowCORS(w, r)
	const total = 500
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	size, _ := strconv.Atoi(r.URL.Query().Get("size"))
	if page < 1 {
		page = 1
	}
	if size < 1 || size > 100 {
		size = 20
	}
	items := []map[string]any{}
	for i := (page-1)*size + 1; i <= page*size && i <= total; i++ {
		items = append(items, map[string]any{
			"id":         i,
			"name":       fmt.Sprintf("Item %03d", i),
			"price":      float64((i*37)%10000) / 100,
			"department": departments[i%len(departments)],
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"page": page, "size": size, "total": total, "items": items})
}

func spaHandler(dir string) http.Handler {
	files := http.StripPrefix("/spa/", http.FileServer(http.Dir(dir)))
	return noCache(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(r.URL.Path, "/spa/")
		if rel != "" {
			if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(rel))); err == nil {
				files.ServeHTTP(w, r)
				return
			}
		}
		index := filepath.Join(dir, "index.html")
		if _, err := os.Stat(index); err != nil {
			http.Error(w, "SPA not built: run `pnpm --dir testbed/spa build`", http.StatusNotFound)
			return
		}
		http.ServeFile(w, r, index)
	}))
}

func noCache(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s%s (%s)", r.Method, r.Host, r.URL.RequestURI(), time.Since(start).Round(time.Millisecond))
	})
}
