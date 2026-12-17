package artifacts_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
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
