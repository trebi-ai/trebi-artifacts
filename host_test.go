package artifacts_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
	"github.com/trebi-ai/trebi-artifacts/contract"
	"github.com/trebi-ai/trebi-artifacts/dirstore"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

const sample = `import { useState } from "react";
export default function App() { const [n] = useState(1); return <p>{n}</p>; }
`

// bundleHost makes a host over a read-only bundle.
func bundleHost(t *testing.T, files map[string]string, o artifacts.HostOptions) (*artifacts.Host, *dirstore.Store) {
	t.Helper()
	root := t.TempDir()
	store, err := dirstore.New(root)
	if err != nil {
		t.Fatal(err)
	}
	fsys := fstest.MapFS{}
	for p, body := range files {
		fsys[p] = &fstest.MapFile{Data: []byte(body)}
	}
	if _, err := store.Put(context.Background(), "art_1", fsys); err != nil {
		t.Fatal(err)
	}
	if o.Elements == nil {
		l, err := elements.New(elements.FS())
		if err != nil {
			t.Fatal(err)
		}
		o.Elements = l
	}
	if o.Builds == nil {
		o.Builds = store
	}
	h, err := artifacts.NewHost(store, bytes.Repeat([]byte{7}, 32), o)
	if err != nil {
		t.Fatal(err)
	}
	return h, store
}

func linkToken(t *testing.T, h *artifacts.Host) string {
	t.Helper()
	l, err := h.Link(context.Background(), "art_1", 0, "ui", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	return strings.Split(strings.TrimPrefix(l.URL, "/a/"), "/")[0]
}

func get(h *artifacts.Host, target string, header map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, target, nil)
	for k, v := range header {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.Handler().ServeHTTP(w, req)
	return w
}

// assertSandboxed checks the page isolation rule on one reply.
func assertSandboxed(t *testing.T, w *httptest.ResponseRecorder, origin string) {
	t.Helper()
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "sandbox allow-scripts") {
		t.Errorf("status %d: csp has no sandbox allow-scripts: %q", w.Code, csp)
	}
	for _, bad := range []string{"allow-same-origin", "allow-forms", "allow-top-navigation"} {
		if strings.Contains(csp, bad) {
			t.Errorf("status %d: csp has %s: %q", w.Code, bad, csp)
		}
	}
	var connect string
	for _, d := range strings.Split(csp, "; ") {
		if strings.HasPrefix(d, "connect-src ") {
			connect = strings.TrimPrefix(d, "connect-src ")
		}
	}
	if strings.Contains(connect, "'self'") || strings.Contains(connect, "*") || strings.Contains(connect, origin+" ") ||
		connect == origin || strings.HasSuffix(connect, " "+origin) {
		t.Errorf("status %d: connect-src = %q", w.Code, connect)
	}
	if w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("status %d: no nosniff", w.Code)
	}
}

func TestContentRepliesStaySandboxed(t *testing.T) {
	t.Parallel()
	docFiles := map[string]string{
		"trebi.json": `{"type":"doc"}`,
		"doc.md":     "# Title\n\nHello\n",
	}
	canvasFiles := map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><body>board</body></html>",
	}
	pageFiles := map[string]string{"App.jsx": sample}
	plainFiles := map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}

	cases := []struct {
		name   string
		files  map[string]string
		build  bool
		path   string
		query  string
		status int
	}{
		{name: "plain file", files: plainFiles, path: "/a/%s/index.html", status: 200},
		{name: "html with theme", files: plainFiles, path: "/a/%s/index.html", query: "?theme=dark", status: 200},
		{name: "doc viewer", files: docFiles, path: "/a/%s/", status: 200},
		{name: "canvas board", files: canvasFiles, path: "/a/%s/b.html", status: 200},
		{name: "react shell", files: pageFiles, build: true, path: "/a/%s/", status: 200},
		{name: "react app.js", files: pageFiles, build: true, path: "/a/%s/__build/app.js", status: 200},
		{name: "304", files: plainFiles, path: "/a/%s/index.html", status: 304},
		{name: "404", files: plainFiles, path: "/a/%s/nope.html", status: 404},
		{name: "bad cap", files: plainFiles, path: "/a/bad.cap/index.html", status: 403},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			h, store := bundleHost(t, c.files, artifacts.HostOptions{})
			if c.build {
				b := artifacts.Build{JS: []byte("export default 1;"), CSS: []byte("body{}")}
				if err := store.SaveBuild(context.Background(), "art_1", 1, b); err != nil {
					t.Fatal(err)
				}
			}
			token := linkToken(t, h)
			target := strings.ReplaceAll(c.path, "%s", token) + c.query
			header := map[string]string{}
			if c.status == http.StatusNotModified {
				w := get(h, target, nil)
				header["If-None-Match"] = w.Header().Get("ETag")
			}
			w := get(h, target, header)
			if w.Code != c.status {
				t.Fatalf("status %d, want %d: %s", w.Code, c.status, w.Body)
			}
			assertSandboxed(t, w, "example.com")
		})
	}
}

func TestContentRepliesHead(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	req := httptest.NewRequest(http.MethodHead, "/a/"+token+"/index.html", nil)
	w := httptest.NewRecorder()
	h.Handler().ServeHTTP(w, req)
	if w.Code != 200 || w.Body.Len() != 0 {
		t.Fatalf("head: status %d, body %d", w.Code, w.Body.Len())
	}
	assertSandboxed(t, w, "example.com")
}

func TestContentRepliesExpired(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	l := artifacts.NewLinker(bytes.Repeat([]byte{7}, 32))
	l.SetNow(func() time.Time { return time.Now().Add(-2 * time.Hour) })
	token := l.Mint(artifacts.Cap{ArtifactID: "art_1", N: 1, Expires: time.Now().Add(-time.Hour)})
	w := get(h, "/a/"+token+"/index.html", nil)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expired: status %d", w.Code)
	}
	assertSandboxed(t, w, "example.com")
}

func TestRuntimeHTMLSandboxed(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<p>x</p>"}, artifacts.HostOptions{})
	w := get(h, "/_t/elements@1/doc.html", nil)
	if w.Code != 200 {
		t.Fatalf("doc.html: status %d", w.Code)
	}
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "sandbox allow-scripts") || strings.Contains(csp, "allow-same-origin") {
		t.Errorf("doc.html csp = %q", csp)
	}
	if w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Error("doc.html has no nosniff")
	}
	w = get(h, "/_t/elements@1/trebi.js", nil)
	if w.Code != 200 || w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("trebi.js: status %d, nosniff %q", w.Code, w.Header().Get("X-Content-Type-Options"))
	}
}

func TestBridgeRejectsOpaqueOrigin(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<p>x</p>"}, artifacts.HostOptions{})
	do := func(origin, ct, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/bridge", strings.NewReader(body))
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		if ct != "" {
			req.Header.Set("Content-Type", ct)
		}
		w := httptest.NewRecorder()
		h.Handler().ServeHTTP(w, req)
		return w
	}
	if w := do("null", "application/json", `{}`); w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), "forbidden") {
		t.Errorf("opaque origin: status %d, body %s", w.Code, w.Body)
	}
	if w := do("", "application/json", `{"cap":"bad","hello":{"v":"trebi-artifact/1","type":"hello"}}`); w.Code != http.StatusForbidden {
		t.Errorf("bad cap: status %d, body %s", w.Code, w.Body)
	}
	if w := do("", "text/plain", `{}`); w.Code != http.StatusUnsupportedMediaType {
		t.Errorf("text/plain: status %d", w.Code)
	}
	if w := do("", "application/json", `{"cap":"bad","hello":{"v":"trebi-artifact/1","type":"hello"}}`); w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("bridge sends a CORS header")
	}
}

func TestBridgeRouter(t *testing.T) {
	t.Parallel()
	comments := &fakeComments{}
	h, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"doc","capabilities":{"downloads":{}}}`,
		"doc.md":     "# T\n",
	}, artifacts.HostOptions{Comments: comments, Handlers: map[artifacts.Capability]artifacts.Handler{
		artifacts.CapDownloads: downloadsHandler{},
	}})
	token := linkToken(t, h)
	ready, err := h.Bridge().Hello(context.Background(), token, artifacts.Hello{V: artifacts.Protocol, Type: artifacts.FrameHello})
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, c := range ready.Capabilities {
		names = append(names, string(c))
	}
	if strings.Join(names, ",") != "downloads,comments" {
		t.Fatalf("ready capabilities %v", names)
	}
	// Undeclared capability.
	_, err = h.Bridge().Call(context.Background(), token, artifacts.Request{V: artifacts.Protocol, Type: artifacts.FrameRequest, ID: "1", Capability: artifacts.CapData})
	var undeclared *artifacts.NotDeclaredError
	if !errors.As(err, &undeclared) {
		t.Fatalf("undeclared: %v", err)
	}
	// Declared with no handler.
	_, err = h.Bridge().Call(context.Background(), token, artifacts.Request{V: artifacts.Protocol, Type: artifacts.FrameRequest, ID: "2", Capability: artifacts.CapUser})
	if !errors.Is(err, artifacts.ErrUnavailable) {
		t.Fatalf("no handler: %v", err)
	}
	// ConfirmRequiredError gives 409 through Handler().
	hc, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"doc","capabilities":{"downloads":{}}}`,
		"doc.md":     "# T\n",
	}, artifacts.HostOptions{Handlers: map[artifacts.Capability]artifacts.Handler{artifacts.CapDownloads: confirmHandler{}}})
	token2 := linkToken(t, hc)
	body, _ := json.Marshal(map[string]any{"cap": token2, "request": map[string]any{
		"v": artifacts.Protocol, "type": artifacts.FrameRequest, "id": "3", "capability": artifacts.CapDownloads, "method": "save"}})
	req := httptest.NewRequest(http.MethodPost, "/bridge", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	hc.Handler().ServeHTTP(w, req)
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "confirm_required") {
		t.Fatalf("confirm: status %d, body %s", w.Code, w.Body)
	}
	// comments.list works.
	body, _ = json.Marshal(map[string]any{"cap": token, "request": map[string]any{
		"v": artifacts.Protocol, "type": artifacts.FrameRequest, "id": "4", "capability": artifacts.CapComments, "method": "list", "args": map[string]any{}}})
	req = httptest.NewRequest(http.MethodPost, "/bridge", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	h.Handler().ServeHTTP(w, req)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"c1"`) {
		t.Fatalf("comments.list: status %d, body %s", w.Code, w.Body)
	}
}

func TestServeContent(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	w := get(h, "/a/"+token+"/index.html", nil)
	if w.Code != 200 || w.Header().Get("ETag") == "" {
		t.Fatalf("get: status %d, etag %q", w.Code, w.Header().Get("ETag"))
	}
	assertSandboxed(t, w, "example.com")
	etag := w.Header().Get("ETag")
	if w = get(h, "/a/"+token+"/index.html", map[string]string{"If-None-Match": etag}); w.Code != http.StatusNotModified {
		t.Fatalf("304: status %d", w.Code)
	}
	// A bad cap keeps the isolation headers.
	w = get(h, "/a/bad/index.html", nil)
	if w.Code != http.StatusForbidden {
		t.Fatalf("bad cap: status %d", w.Code)
	}
	assertSandboxed(t, w, "example.com")
	// ServeContent returns the error and writes no body.
	req := httptest.NewRequest(http.MethodGet, "/a/bad/index.html", nil)
	w = httptest.NewRecorder()
	if err := h.ServeContent(w, req, "bad", "index.html"); !errors.Is(err, artifacts.ErrBadCap) {
		t.Fatalf("ServeContent err = %v", err)
	}
	if w.Body.Len() != 0 {
		t.Fatalf("ServeContent wrote a body: %s", w.Body)
	}
}

type fakeComments struct{}

func (fakeComments) List(context.Context, string, int, artifacts.CommentsListArgs) ([]artifacts.Comment, error) {
	return []artifacts.Comment{{ID: "c1", Text: "hi"}}, nil
}

func (fakeComments) Add(context.Context, string, int, artifacts.CommentsAddArgs) (artifacts.Comment, error) {
	return artifacts.Comment{ID: "c2"}, nil
}

type downloadsHandler struct{}

func (downloadsHandler) Handle(context.Context, artifacts.Page, artifacts.Request) (any, error) {
	return artifacts.DownloadsSaveResult{}, nil
}

type confirmHandler struct{}

func (confirmHandler) Handle(context.Context, artifacts.Page, artifacts.Request) (any, error) {
	return nil, &artifacts.ConfirmRequiredError{Confirm: artifacts.Confirm{ConfirmID: "cf_1", Connection: "c", Operation: "o"}}
}

func TestServeHost(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	serve := func(reload string) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/h/"+token+"/", nil)
		if err := h.ServeHost(w, req, token, artifacts.HostPageOptions{Reload: reload}); err != nil {
			t.Fatal(err)
		}
		return w
	}
	const marker = `<script type="application/json" id="trebi-host">`
	configOf := func(body string) artifacts.HostConfig {
		t.Helper()
		i := strings.Index(body, marker)
		if i < 0 {
			t.Fatalf("body has no config marker:\n%s", body)
		}
		end := strings.Index(body[i:], "</script>")
		if end < 0 {
			t.Fatalf("config script does not end:\n%s", body)
		}
		var cfg artifacts.HostConfig
		if err := json.Unmarshal([]byte(body[i+len(marker):i+end]), &cfg); err != nil {
			t.Fatalf("config: %v", err)
		}
		return cfg
	}

	w := serve("")
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	cfg := configOf(w.Body.String())
	if cfg.V != 1 || cfg.Page != "/a/"+token+"/" || cfg.Cap != token || cfg.Bridge != "/bridge" || cfg.Reload != "" {
		t.Fatalf("config %+v", cfg)
	}
	if cfg.Type != artifacts.KindHTML || cfg.Title != "art_1" || cfg.Frames || cfg.Popups {
		t.Fatalf("config %+v", cfg)
	}
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "frame-src http://example.com/a/"+token+"/") {
		t.Errorf("csp has no frame-src: %q", csp)
	}
	if connect := cspDirective(csp, "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm" {
		t.Errorf("connect-src = %q", connect)
	}
	for _, bad := range []string{"'self'", "*"} {
		if strings.Contains(cspDirective(csp, "connect-src"), bad) {
			t.Errorf("connect-src has %s: %q", bad, csp)
		}
	}
	if w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("Referrer-Policy") != "no-referrer" || w.Header().Get("X-Frame-Options") != "DENY" {
		t.Errorf("isolation headers: %v", w.Header())
	}

	w = serve("/_reload")
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm http://example.com/_reload" {
		t.Errorf("connect-src with reload = %q", connect)
	}

	// Handler serves the same page at /h/<cap>/.
	w = get(h, "/h/"+token+"/", nil)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), marker) {
		t.Fatalf("handler: status %d body %s", w.Code, w.Body)
	}

	if err := h.ServeHost(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/h/bad/", nil), "bad.cap", artifacts.HostPageOptions{}); !errors.Is(err, artifacts.ErrBadCap) {
		t.Errorf("bad cap: %v", err)
	}
}

func TestServeHostEscapesConfig(t *testing.T) {
	t.Parallel()
	title := "</script><script>alert(1)</script>"
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html><html><body>plain</body></html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	lib, err := elements.New(elements.FS())
	if err != nil {
		t.Fatal(err)
	}
	h, err := artifacts.NewHost(dirstore.NewBundle(dir, title), bytes.Repeat([]byte{7}, 32), artifacts.HostOptions{Elements: lib})
	if err != nil {
		t.Fatal(err)
	}
	l, err := h.Link(context.Background(), title, 1, "ui", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	token := strings.Split(strings.TrimPrefix(l.URL, "/a/"), "/")[0]
	w := httptest.NewRecorder()
	if err := h.ServeHost(w, httptest.NewRequest(http.MethodGet, "/h/"+token+"/", nil), token, artifacts.HostPageOptions{}); err != nil {
		t.Fatal(err)
	}
	body := w.Body.String()
	if strings.Contains(body, "</script><script>") {
		t.Fatalf("the body holds the title as HTML:\n%s", body)
	}
	const marker = `<script type="application/json" id="trebi-host">`
	i := strings.Index(body, marker)
	end := strings.Index(body[i:], "</script>")
	var cfg artifacts.HostConfig
	if err := json.Unmarshal([]byte(body[i+len(marker):i+end]), &cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.Title != title {
		t.Fatalf("title %q", cfg.Title)
	}
}

func TestLinkHostURL(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<p>x</p>"}, artifacts.HostOptions{})
	l, err := h.Link(context.Background(), "art_1", 0, "ui", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	token := strings.Split(strings.TrimPrefix(l.URL, "/a/"), "/")[0]
	if l.HostURL != "/h/"+token+"/" {
		t.Fatalf("host url %q, cap %q", l.HostURL, token)
	}
}

func TestServeLatest(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<p>x</p>"}, artifacts.HostOptions{})
	w := httptest.NewRecorder()
	if err := h.ServeLatest(w, httptest.NewRequest(http.MethodGet, "/h/id/art_1", nil), "art_1", artifacts.HostPageOptions{}); err != nil {
		t.Fatal(err)
	}
	if w.Code != http.StatusSeeOther || !strings.HasPrefix(w.Header().Get("Location"), "/h/") || !strings.HasSuffix(w.Header().Get("Location"), "/") {
		t.Fatalf("status %d location %q", w.Code, w.Header().Get("Location"))
	}
	loc := w.Header().Get("Location")
	token := strings.Trim(strings.TrimPrefix(loc, "/h/"), "/")
	w2 := httptest.NewRecorder()
	if err := h.ServeHost(w2, httptest.NewRequest(http.MethodGet, loc, nil), token, artifacts.HostPageOptions{}); err != nil {
		t.Fatal("the cap of the redirect does not open")
	}
	if err := h.ServeLatest(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/h/id/nope", nil), "nope", artifacts.HostPageOptions{}); !errors.Is(err, artifacts.ErrNotFound) {
		t.Errorf("unknown id: %v", err)
	}
}

// cspDirective gives the value of one directive of a CSP.
func cspDirective(csp, name string) string {
	for _, d := range strings.Split(csp, "; ") {
		if strings.HasPrefix(d, name+" ") {
			return strings.TrimPrefix(d, name+" ")
		}
	}
	return ""
}

// A React page with its entry in a folder links to its shell at the root. The link must not name
// the JSX file, or the shell never loads.
func TestLinkReactPageStaysAtRoot(t *testing.T) {
	t.Parallel()
	files := map[string]string{"trebi.json": `{"type":"app","entry":"src/App.jsx"}`, "src/App.jsx": sample}
	h, store := bundleHost(t, files, artifacts.HostOptions{})
	if err := store.SaveBuild(context.Background(), "art_1", 1, artifacts.Build{JS: []byte("export default 1;"), CSS: []byte("body{}")}); err != nil {
		t.Fatal(err)
	}
	l, err := h.Link(context.Background(), "art_1", 0, "ui", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	token := strings.Split(strings.TrimPrefix(l.URL, "/a/"), "/")[0]
	if l.URL != "/a/"+token+"/" || l.Entry != "src/App.jsx" {
		t.Fatalf("a React page links to %q, want /a/%s/", l.URL, token)
	}
	w := get(h, l.URL, nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "__build/app.js") {
		t.Fatalf("shell: status %d, body %s", w.Code, w.Body)
	}
}

// The root page of a canvas is the viewer of the elements. The board script goes on a board page
// only.
func TestCanvasViewerPageHasNoBoardScript(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><head><title>b</title></head><body>board</body></html>",
	}
	h, _ := bundleHost(t, files, artifacts.HostOptions{})
	token := linkToken(t, h)
	w := get(h, "/a/"+token+"/", nil)
	body := w.Body.String()
	if w.Code != 200 || strings.Contains(body, "board.js") || !strings.Contains(body, "canvas.js") {
		t.Fatalf("viewer: status %d, body %s", w.Code, body)
	}
	w = get(h, "/a/"+token+"/b.html", nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "board.js") {
		t.Fatalf("board: status %d, body %s", w.Code, w.Body)
	}
}

// A file of a canvas that is not a board page is a plain file. The board step must not panic
// on it.
func TestOpenBoardNonHTMLDoesNotPanic(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><body>board</body></html>",
		"notes.txt":   "notes",
	}
	h, _ := bundleHost(t, files, artifacts.HostOptions{})
	token := linkToken(t, h)
	w := get(h, "/a/"+token+"/notes.txt", nil)
	if w.Code != 200 || w.Body.String() != "notes" {
		t.Fatalf("plain file of a canvas: status %d, body %q", w.Code, w.Body)
	}
}

func TestServeContentLiveInjectsScript(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><head></head><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	plain := get(h, "/a/"+token+"/index.html", nil)
	live := get(h, "/a/"+token+"/index.html?live=1", nil)
	if live.Code != 200 || !strings.Contains(live.Body.String(), `src="/_t/elements@1/live.js"`) {
		t.Fatalf("live: status %d body %s", live.Code, live.Body)
	}
	if strings.Contains(plain.Body.String(), "live.js") {
		t.Fatalf("no live adds the script: %s", plain.Body)
	}
	if live.Header().Get("ETag") == "" || live.Header().Get("ETag") == plain.Header().Get("ETag") {
		t.Fatalf("the ETag did not change: %q %q", plain.Header().Get("ETag"), live.Header().Get("ETag"))
	}
	if live.Header().Get("Content-Length") == plain.Header().Get("Content-Length") {
		t.Fatalf("the Content-Length did not change: %q %q", plain.Header().Get("Content-Length"), live.Header().Get("Content-Length"))
	}
	// A board page and the canvas viewer do not get it.
	files := map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><head><title>b</title></head><body>board</body></html>",
	}
	h, _ = bundleHost(t, files, artifacts.HostOptions{})
	token = linkToken(t, h)
	if w := get(h, "/a/"+token+"/?live=1", nil); strings.Contains(w.Body.String(), "live.js") {
		t.Fatalf("the canvas viewer got live.js: %s", w.Body)
	}
	if w := get(h, "/a/"+token+"/b.html?live=1", nil); strings.Contains(w.Body.String(), "live.js") {
		t.Fatalf("a board page got live.js: %s", w.Body)
	}
}

// TestServeContentCommentInjectsScript: ?comment=1 adds live.js to the entry of a saved plain
// page, as ?live=1 does. A board page of a canvas does not change.
func TestServeContentCommentInjectsScript(t *testing.T) {
	t.Parallel()
	files := map[string]string{"index.html": "<!doctype html><html><head></head><body>plain</body></html>"}
	h, _ := bundleHost(t, files, artifacts.HostOptions{})
	token := linkToken(t, h)
	if w := get(h, "/a/"+token+"/index.html?comment=1", nil); w.Code != 200 || !strings.Contains(w.Body.String(), `src="/_t/elements@1/live.js"`) {
		t.Fatalf("comment: status %d body %s", w.Code, w.Body)
	}
	// A board page does not change.
	h, _ = bundleHost(t, map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><head><title>b</title></head><body>board</body></html>",
	}, artifacts.HostOptions{})
	token = linkToken(t, h)
	for _, target := range []string{"/a/" + token + "/?comment=1", "/a/" + token + "/b.html?comment=1"} {
		if w := get(h, target, nil); strings.Contains(w.Body.String(), "live.js") {
			t.Fatalf("%s got live.js: %s", target, w.Body)
		}
	}
}

func TestServeContentErrorHasCORS(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	w := get(h, "/a/"+token+"/nope.html", nil)
	if w.Code != http.StatusNotFound {
		t.Fatalf("status %d", w.Code)
	}
	if got := w.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Access-Control-Allow-Origin %q", got)
	}
	// A HEAD probe from an opaque origin sees the same.
	req := httptest.NewRequest(http.MethodHead, "/a/"+token+"/nope.html", nil)
	req.Header.Set("Origin", "null")
	w = httptest.NewRecorder()
	h.Handler().ServeHTTP(w, req)
	if w.Code != http.StatusNotFound || w.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("head: status %d acao %q", w.Code, w.Header().Get("Access-Control-Allow-Origin"))
	}
}

func TestHostOptionsReload(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{Reload: "/_reload"})
	token := linkToken(t, h)
	w := get(h, "/h/"+token+"/", nil)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"reload":"/_reload"`) {
		t.Fatalf("host: status %d body %s", w.Code, w.Body)
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "/_reload") {
		t.Fatalf("csp %q", w.Header().Get("Content-Security-Policy"))
	}
}

func TestExportURLExpires(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	h, store := bundleHost(t, map[string]string{"doc.md": "# T\n"}, artifacts.HostOptions{Now: func() time.Time { return now }})
	makeURL, err := h.ExportURL(context.Background(), "art_1", 1, "http://127.0.0.1:8080")
	if err != nil {
		t.Fatal(err)
	}
	u := makeURL("doc.md", url.Values{"print": {"1"}})
	rest := strings.TrimPrefix(u, "http://127.0.0.1:8080/a/")
	token, path, _ := strings.Cut(rest, "/")
	if token == "" || path != "doc.md?print=1" {
		t.Fatalf("url = %s", u)
	}
	_, _, cap, err := h.OpenLink(context.Background(), token, "doc.md", artifacts.OpenOpts{})
	if err != nil {
		t.Fatal(err)
	}
	if cap.Viewer != "export" || !cap.Expires.Equal(now.Add(5*time.Minute)) {
		t.Errorf("cap = %+v", cap)
	}
	// Six minutes later the link is expired.
	later, err := artifacts.NewHost(store, bytes.Repeat([]byte{7}, 32), artifacts.HostOptions{
		Now: func() time.Time { return now.Add(6 * time.Minute) },
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := later.OpenLink(context.Background(), token, "doc.md", artifacts.OpenOpts{}); !errors.Is(err, artifacts.ErrCapExpired) {
		t.Errorf("err = %v, want ErrCapExpired", err)
	}
}

// servedConfig serves the host page of the token with the options and gives its config.
func servedConfig(t *testing.T, h *artifacts.Host, token string, o artifacts.HostPageOptions) (artifacts.HostConfig, *httptest.ResponseRecorder) {
	t.Helper()
	w := httptest.NewRecorder()
	if err := h.ServeHost(w, httptest.NewRequest(http.MethodGet, "/h/"+token+"/", nil), token, o); err != nil {
		t.Fatal(err)
	}
	const marker = `<script type="application/json" id="trebi-host">`
	body := w.Body.String()
	i := strings.Index(body, marker)
	if i < 0 {
		t.Fatalf("body has no config marker:\n%s", body)
	}
	end := strings.Index(body[i:], "</script>")
	var cfg artifacts.HostConfig
	if err := json.Unmarshal([]byte(body[i+len(marker):i+end]), &cfg); err != nil {
		t.Fatal(err)
	}
	return cfg, w
}

func TestHostIcon(t *testing.T) {
	t.Parallel()
	colors := map[artifacts.HostState]string{
		artifacts.HostSaved:   "#5AAEE8",
		artifacts.HostLive:    "#1FB386",
		artifacts.HostWaiting: "#E9A21A",
	}
	for state, color := range colors {
		got := artifacts.HostIcon(state)
		if !strings.HasPrefix(got, "data:image/svg+xml,") {
			t.Fatalf("%s: %q", state, got)
		}
		raw, err := url.PathUnescape(strings.TrimPrefix(got, "data:image/svg+xml,"))
		if err != nil {
			t.Fatal(err)
		}
		want, err := fs.ReadFile(contract.FS(), "host-icons/"+string(state)+".svg")
		if err != nil {
			t.Fatal(err)
		}
		if raw != strings.TrimSpace(string(want)) {
			t.Errorf("%s: %s", state, raw)
		}
		if !strings.Contains(raw, `stroke="`+color+`"`) {
			t.Errorf("%s: no ring of %s", state, color)
		}
		if state == artifacts.HostWaiting {
			if !strings.Contains(raw, `stroke-dasharray="5 4"`) || strings.Count(raw, "<circle") != 1 {
				t.Errorf("waiting: %s", raw)
			}
		} else if strings.Count(raw, "<circle") != 2 {
			t.Errorf("%s: %s", state, raw)
		}
	}
	saved := artifacts.HostIcon(artifacts.HostSaved)
	if artifacts.HostIcon("") != saved || artifacts.HostIcon("later") != saved {
		t.Errorf("an unknown state must give the saved mark")
	}
}

func TestServeHostState(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	cfg, _ := servedConfig(t, h, token, artifacts.HostPageOptions{State: artifacts.HostLive, Of: 6})
	if cfg.State != artifacts.HostLive || cfg.N != 1 || cfg.Of != 6 {
		t.Errorf("live: %+v", cfg)
	}
	cfg, w := servedConfig(t, h, token, artifacts.HostPageOptions{State: artifacts.HostWaiting})
	if cfg.State != artifacts.HostWaiting || cfg.Of != 0 {
		t.Errorf("waiting: %+v", cfg)
	}
	if strings.Contains(w.Body.String(), `"of"`) {
		t.Errorf("of 0 is in the config: %s", w.Body.String())
	}
	cfg, w = servedConfig(t, h, token, artifacts.HostPageOptions{})
	if cfg.State != "" || strings.Contains(w.Body.String(), `"state"`) {
		t.Errorf("saved: %+v", cfg)
	}
}

func TestServeHostIcon(t *testing.T) {
	t.Parallel()
	png := func(n int) string {
		return string(append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, n)...))
	}
	cases := []struct {
		name, file, body, mime string
	}{
		{"a png", "logo.png", png(100), "image/png"},
		{"an svg", "logo.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"/>`, "image/svg+xml"},
		{"too large", "logo.png", png(70 * 1024), ""},
		{"text as a png", "logo.png", "plain words", ""},
	}
	for _, c := range cases {
		files := map[string]string{
			"index.html": "<!doctype html><html><body>plain</body></html>",
			"trebi.json": `{"type":"app","entry":"index.html","icon":"` + c.file + `"}`,
			c.file:       c.body,
		}
		h, _ := bundleHost(t, files, artifacts.HostOptions{})
		cfg, _ := servedConfig(t, h, linkToken(t, h), artifacts.HostPageOptions{})
		if c.mime == "" {
			if cfg.Icon != "" {
				t.Errorf("%s: icon = %q", c.name, cfg.Icon)
			}
			continue
		}
		prefix := "data:" + c.mime + ";base64,"
		if !strings.HasPrefix(cfg.Icon, prefix) {
			t.Errorf("%s: icon = %q", c.name, cfg.Icon)
			continue
		}
		raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(cfg.Icon, prefix))
		if err != nil || string(raw) != c.body {
			t.Errorf("%s: the icon differs from the file: %v", c.name, err)
		}
	}
	// No icon in the manifest: no icon in the config.
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	if cfg, _ := servedConfig(t, h, linkToken(t, h), artifacts.HostPageOptions{}); cfg.Icon != "" {
		t.Errorf("icon = %q", cfg.Icon)
	}
}

func TestServeHostExport(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	o := artifacts.HostPageOptions{Export: &artifacts.HostExport{
		URL:     "/v1/artifacts/{id}/export",
		Formats: []artifacts.ExportFormat{artifacts.ExportPDF, artifacts.ExportPNG},
	}}
	cfg, w := servedConfig(t, h, token, o)
	if cfg.Export == nil || cfg.Export.URL != "/v1/artifacts/art_1/export" || len(cfg.Export.Formats) != 2 {
		t.Fatalf("export = %+v", cfg.Export)
	}
	csp := w.Header().Get("Content-Security-Policy")
	if connect := cspDirective(csp, "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm http://example.com/v1/artifacts/art_1/export" {
		t.Errorf("connect-src = %q", connect)
	}
	if img := cspDirective(csp, "img-src"); img != "data: http://example.com/_t/" {
		t.Errorf("img-src = %q", img)
	}
	// No export route: the CSP has no route, and the config has no export.
	_, w = servedConfig(t, h, token, artifacts.HostPageOptions{})
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm" {
		t.Errorf("connect-src = %q", connect)
	}
	_, w = servedConfig(t, h, token, artifacts.HostPageOptions{Export: &artifacts.HostExport{URL: "/v1/artifacts/{id}/export"}})
	// host.html names the control id="export", so the check is the key of the config.
	if body := w.Body.String(); strings.Contains(body, `"export":`) || !strings.Contains(cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"), "http://example.com/bridge/confirm") || strings.Contains(cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"), "export") {
		t.Errorf("an export route with no format must not be in the page: %s", body)
	}
}

func TestServeHostTimeline(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	at := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	o := artifacts.HostPageOptions{
		Timeline: &artifacts.HostTimeline{
			Versions: []artifacts.HostVersion{
				{N: 3, At: at, By: "you"},
				{N: 2, At: at.Add(-time.Hour), By: "browser", Label: "snapshot"},
			},
			Changed: 2,
		},
		Follow:     true,
		VersionURL: "/artifacts/t1/v/{n}",
		LatestURL:  "/artifacts/t1",
		Snapshot:   "/artifacts/t1/snapshot",
	}
	cfg, w := servedConfig(t, h, token, o)
	tl := cfg.Timeline
	if tl == nil || len(tl.Versions) != 2 || tl.Changed != 2 {
		t.Fatalf("timeline %+v", tl)
	}
	first := tl.Versions[0]
	if first.N != 3 || !first.At.Equal(at) || first.By != "you" || first.Label != "" {
		t.Errorf("the newest version %+v", first)
	}
	second := tl.Versions[1]
	if second.N != 2 || !second.At.Equal(at.Add(-time.Hour)) || second.By != "browser" || second.Label != "snapshot" {
		t.Errorf("the oldest version %+v", second)
	}
	// {n} stays in the address: the host page fills it.
	if !cfg.Follow || cfg.VersionURL != "/artifacts/t1/v/{n}" || cfg.LatestURL != "/artifacts/t1" || cfg.Snapshot != "/artifacts/t1/snapshot" {
		t.Errorf("follow %v, version_url %q, latest_url %q, snapshot %q", cfg.Follow, cfg.VersionURL, cfg.LatestURL, cfg.Snapshot)
	}
	for _, key := range []string{`"timeline":`, `"follow":true`, `"version_url":"/artifacts/t1/v/{n}"`, `"latest_url":"/artifacts/t1"`, `"snapshot":"/artifacts/t1/snapshot"`} {
		if !bytes.Contains(pageConfig(t, w), []byte(key)) {
			t.Errorf("the page has no %s", key)
		}
	}
	// The snapshot route is a route that the page calls. The two addresses are not.
	connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src")
	if connect != "http://example.com/bridge http://example.com/bridge/confirm http://example.com/artifacts/t1/snapshot" {
		t.Errorf("connect-src = %q", connect)
	}
}

func TestServeHostNoTimelineKeepsSwitch(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	cfg, w := servedConfig(t, h, token, artifacts.HostPageOptions{State: artifacts.HostLive, Switch: "/artifacts/t1/live"})
	if cfg.Switch != "/artifacts/t1/live" || cfg.State != artifacts.HostLive {
		t.Errorf("switch %q, state %q", cfg.Switch, cfg.State)
	}
	// A host that sets no new field has no new key in its page.
	raw := pageConfig(t, w)
	for _, key := range []string{`"timeline"`, `"follow"`, `"version_url"`, `"latest_url"`, `"snapshot"`} {
		if bytes.Contains(raw, []byte(key)) {
			t.Errorf("the page has %s with no timeline: %s", key, raw)
		}
	}
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm" {
		t.Errorf("connect-src = %q", connect)
	}
}

// TestServeHostSessionConfig: the config has the session route with the id of
// the artifact in place of {id}, and the CSP connect-src has the route and its
// folder, for the list of the sessions. With no route, the config has no
// session and the CSP has no source for it.
func TestServeHostSessionConfig(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	cfg, w := servedConfig(t, h, token, artifacts.HostPageOptions{Session: &artifacts.HostSession{URL: "/v1/artifacts/{id}/session"}})
	if cfg.Session == nil || cfg.Session.URL != "/v1/artifacts/art_1/session" {
		t.Fatalf("session = %+v", cfg.Session)
	}
	if raw := pageConfig(t, w); !bytes.Contains(raw, []byte(`"session":{"url":"/v1/artifacts/art_1/session"}`)) {
		t.Errorf("the page has no session route: %s", raw)
	}
	const route = "http://example.com/v1/artifacts/art_1/session"
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm "+route+" "+route+"/" {
		t.Errorf("connect-src = %q", connect)
	}
	// The route comes after the share route and before the snapshot route.
	_, w = servedConfig(t, h, token, artifacts.HostPageOptions{
		Share:    &artifacts.HostShare{URL: "/v1/artifacts/{id}/share"},
		Session:  &artifacts.HostSession{URL: "/v1/artifacts/{id}/session"},
		Snapshot: "/v1/artifacts/art_1/snapshot",
	})
	const want = "http://example.com/bridge http://example.com/bridge/confirm http://example.com/v1/artifacts/art_1/share http://example.com/v1/artifacts/art_1/share/ " +
		route + " " + route + "/ http://example.com/v1/artifacts/art_1/snapshot"
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != want {
		t.Errorf("connect-src with share and snapshot = %q", connect)
	}
	// No session route: no session in the config and no source in the CSP.
	for _, o := range []artifacts.HostPageOptions{{}, {Session: &artifacts.HostSession{}}} {
		cfg, w = servedConfig(t, h, token, o)
		raw := pageConfig(t, w)
		connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src")
		if cfg.Session != nil || bytes.Contains(raw, []byte(`"session"`)) || strings.Contains(connect, "session") || connect != "http://example.com/bridge http://example.com/bridge/confirm" {
			t.Errorf("no session route: %+v, config %s, connect-src %q", cfg.Session, raw, connect)
		}
	}
}

// pageConfig gives the JSON of the config in the body of a host page.
func pageConfig(t *testing.T, w *httptest.ResponseRecorder) []byte {
	t.Helper()
	const marker = `<script type="application/json" id="trebi-host">`
	body := w.Body.String()
	i := strings.Index(body, marker)
	if i < 0 {
		t.Fatalf("the page has no config:\n%s", body)
	}
	end := strings.Index(body[i:], "</script>")
	if end < 0 {
		t.Fatalf("the config of the page does not end:\n%s", body)
	}
	return []byte(body[i+len(marker) : i+end])
}

func TestHostTimelineProgress(t *testing.T) {
	t.Parallel()
	none := artifacts.HostTimeline{}
	saved := artifacts.HostTimeline{Versions: []artifacts.HostVersion{{N: 4}}}
	changed := artifacts.HostTimeline{Versions: []artifacts.HostVersion{{N: 5}, {N: 4}}, Changed: 2}
	if !none.Progress() || none.Newest() != 0 {
		t.Errorf("no version is in progress: %+v", none)
	}
	if saved.Progress() || saved.Newest() != 4 {
		t.Errorf("no change with a version is not in progress: %+v", saved)
	}
	if !changed.Progress() || changed.Newest() != 5 {
		t.Errorf("a change is in progress, and the newest version is the first: %+v", changed)
	}
}
