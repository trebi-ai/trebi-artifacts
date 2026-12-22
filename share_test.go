package artifacts_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
)

// tokenOf mints a content link of art_1 for one viewer and gives its token.
func tokenOf(t *testing.T, h *artifacts.Host, viewer string) string {
	t.Helper()
	l, err := h.Link(context.Background(), "art_1", 0, viewer, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	return strings.Split(strings.TrimPrefix(l.URL, "/a/"), "/")[0]
}

// TestHelloShareViewer: a share cap gives the viewer {share, <id>} and no comments; an owner
// cap keeps comments.
func TestHelloShareViewer(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"doc","capabilities":{"downloads":{}}}`,
		"doc.md":     "# T\n",
	}, artifacts.HostOptions{Comments: &fakeComments{}})
	ready, err := h.Bridge().Hello(context.Background(), tokenOf(t, h, artifacts.ShareViewer("s1")),
		artifacts.Hello{V: artifacts.Protocol, Type: artifacts.FrameHello})
	if err != nil {
		t.Fatal(err)
	}
	if ready.Viewer != (artifacts.Viewer{Kind: "share", ID: "s1"}) {
		t.Fatalf("viewer %+v", ready.Viewer)
	}
	var names []string
	for _, c := range ready.Capabilities {
		names = append(names, string(c))
	}
	if strings.Contains(strings.Join(names, ","), "comments") {
		t.Errorf("a share reader got comments: %v", names)
	}
	ready, err = h.Bridge().Hello(context.Background(), tokenOf(t, h, artifacts.ViewerOwner),
		artifacts.Hello{V: artifacts.Protocol, Type: artifacts.FrameHello})
	if err != nil {
		t.Fatal(err)
	}
	if ready.Viewer != (artifacts.Viewer{Kind: artifacts.ViewerOwner, ID: artifacts.ViewerOwner}) {
		t.Fatalf("owner viewer %+v", ready.Viewer)
	}
	names = names[:0]
	for _, c := range ready.Capabilities {
		names = append(names, string(c))
	}
	if !strings.Contains(strings.Join(names, ","), "comments") {
		t.Errorf("the owner lost comments: %v", names)
	}
}

// TestAllowRefusesRevoked: an Allow that gives ErrCapRevoked refuses /h/ and /a/ with 410; a nil
// Allow lets each cap through.
func TestAllowRefusesRevoked(t *testing.T) {
	t.Parallel()
	files := map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}
	h, _ := bundleHost(t, files, artifacts.HostOptions{
		Allow: func(context.Context, artifacts.Cap) error { return artifacts.ErrCapRevoked },
	})
	token := tokenOf(t, h, artifacts.ShareViewer("s1"))
	for _, target := range []string{"/h/" + token + "/", "/a/" + token + "/"} {
		w := get(h, target, nil)
		if w.Code != http.StatusGone || !strings.Contains(w.Body.String(), `"revoked"`) {
			t.Errorf("%s: status %d, body %s", target, w.Code, w.Body)
		}
	}
	// No Allow: each cap passes.
	open, _ := bundleHost(t, files, artifacts.HostOptions{})
	owner := tokenOf(t, open, artifacts.ViewerOwner)
	for _, target := range []string{"/h/" + owner + "/", "/a/" + owner + "/"} {
		if w := get(open, target, nil); w.Code != http.StatusOK {
			t.Errorf("%s: status %d", target, w.Code)
		}
	}
}

// pageCatcher keeps the page of the call that a handler got.
type pageCatcher struct{ pages chan artifacts.Page }

func (p pageCatcher) Handle(_ context.Context, page artifacts.Page, _ artifacts.Request) (any, error) {
	p.pages <- page
	return map[string]any{"ok": true}, nil
}

// TestHandlerGetsShareViewer: a handler sees Page.Viewer == "share:<id>" for a share cap.
func TestHandlerGetsShareViewer(t *testing.T) {
	t.Parallel()
	seen := make(chan artifacts.Page, 1)
	h, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"app","entry":"index.html","capabilities":{"db":{}}}`,
		"index.html": "<p>x</p>",
	}, artifacts.HostOptions{Handlers: map[artifacts.Capability]artifacts.Handler{
		artifacts.CapDB: pageCatcher{pages: seen},
	}})
	token := tokenOf(t, h, artifacts.ShareViewer("s1"))
	if _, err := h.Bridge().Call(context.Background(), token, artifacts.Request{
		V: artifacts.Protocol, Type: artifacts.FrameRequest, ID: "1", Capability: artifacts.CapDB, Method: "put",
	}); err != nil {
		t.Fatal(err)
	}
	select {
	case page := <-seen:
		if page.Viewer != "share:s1" {
			t.Errorf("viewer %q", page.Viewer)
		}
	case <-time.After(time.Second):
		t.Fatal("the handler got no page")
	}
}

// TestRevokedBridgeError: a hello and a request of a revoked cap answer 410 with the code
// revoked, through writeBridgeError.
func TestRevokedBridgeError(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"doc","capabilities":{"downloads":{}}}`,
		"doc.md":     "# T\n",
	}, artifacts.HostOptions{
		Allow: func(context.Context, artifacts.Cap) error { return artifacts.ErrCapRevoked },
	})
	token := tokenOf(t, h, artifacts.ShareViewer("s1"))
	calls := []map[string]any{
		{"cap": token, "hello": map[string]any{"v": artifacts.Protocol, "type": artifacts.FrameHello}},
		{"cap": token, "request": map[string]any{
			"v": artifacts.Protocol, "type": artifacts.FrameRequest, "id": "1", "capability": artifacts.CapDownloads, "method": "save"}},
	}
	for _, call := range calls {
		body, _ := json.Marshal(call)
		req := httptest.NewRequest(http.MethodPost, "/bridge", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.Handler().ServeHTTP(w, req)
		if w.Code != http.StatusGone || !strings.Contains(w.Body.String(), `"revoked"`) ||
			!strings.Contains(w.Body.String(), artifacts.ErrCapRevoked.Error()) {
			t.Errorf("status %d, body %s", w.Code, w.Body)
		}
	}
}

// TestServeHostShareConfig: the config has share with the scopes, and the CSP connect-src has
// the share route and its folder for the revoke calls.
func TestServeHostShareConfig(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := tokenOf(t, h, artifacts.ViewerOwner)
	o := artifacts.HostPageOptions{Share: &artifacts.HostShare{
		URL:     "/v1/artifacts/{id}/share",
		Version: 2,
		Scopes: []artifacts.ShareScope{
			{Scope: "tailnet", Label: "Tailnet link", Detail: "Opens on each device of your Tailscale network", Available: true},
			{Scope: "public", Label: "Public link", Available: false, Reason: "Needs OverSire Cloud"},
		},
	}}
	cfg, w := servedConfig(t, h, token, o)
	if cfg.Share == nil || cfg.Share.URL != "/v1/artifacts/art_1/share" || cfg.Share.Version != 2 || len(cfg.Share.Scopes) != 2 {
		t.Fatalf("share = %+v", cfg.Share)
	}
	if cfg.Share.Scopes[1].Reason != "Needs OverSire Cloud" {
		t.Errorf("scopes %+v", cfg.Share.Scopes)
	}
	connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src")
	for _, want := range []string{"http://example.com/v1/artifacts/art_1/share ", "http://example.com/v1/artifacts/art_1/share/"} {
		if !strings.Contains(connect+" ", want) {
			t.Errorf("connect-src = %q, want %q", connect, want)
		}
	}
	// No share route: no share in the config and no route in the CSP.
	cfg, w = servedConfig(t, h, token, artifacts.HostPageOptions{})
	if cfg.Share != nil || strings.Contains(w.Body.String(), `"share":`) ||
		strings.Contains(cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"), "share") {
		t.Errorf("no share route: %+v, csp %q", cfg.Share, w.Header().Get("Content-Security-Policy"))
	}
}

// TestServeHostComments: the config has comments with the id of the artifact in place of {id}
// and the version of the open page, and the CSP connect-src has the route and its folder, for
// the children of the route. The crop route is in the config, and its folder is in img-src.
// With no route, the config has no comments and the CSP has no source for it.
func TestServeHostComments(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><body>plain</body></html>"}, artifacts.HostOptions{})
	token := tokenOf(t, h, artifacts.ViewerOwner)
	cfg, w := servedConfig(t, h, token, artifacts.HostPageOptions{Comments: &artifacts.HostComments{
		URL:     "/v1/artifacts/{id}/comments",
		Version: 4,
		Crop:    "/artifacts/tok/comments/{comment}/crop.png",
	}})
	if cfg.Comments == nil || cfg.Comments.URL != "/v1/artifacts/art_1/comments" || cfg.Comments.Version != 4 {
		t.Fatalf("comments = %+v", cfg.Comments)
	}
	if raw := pageConfig(t, w); !bytes.Contains(raw, []byte(`"comments":{"url":"/v1/artifacts/art_1/comments","version":4,"crop":"/artifacts/tok/comments/{comment}/crop.png"}`)) {
		t.Errorf("the page has no comments route: %s", raw)
	}
	if img := cspDirective(w.Header().Get("Content-Security-Policy"), "img-src"); img != "data: http://example.com/_t/ http://example.com/artifacts/tok/comments/" {
		t.Errorf("img-src = %q", img)
	}
	const route = "http://example.com/v1/artifacts/art_1/comments"
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != "http://example.com/bridge http://example.com/bridge/confirm "+route+" "+route+"/" {
		t.Errorf("connect-src = %q", connect)
	}
	// The route comes after the session route and before the snapshot route. Version 0 is on the page.
	_, w = servedConfig(t, h, token, artifacts.HostPageOptions{
		Session:  &artifacts.HostSession{URL: "/v1/artifacts/{id}/session"},
		Comments: &artifacts.HostComments{URL: "/v1/artifacts/{id}/comments"},
		Snapshot: "/v1/artifacts/art_1/snapshot",
	})
	const want = "http://example.com/bridge http://example.com/bridge/confirm http://example.com/v1/artifacts/art_1/session http://example.com/v1/artifacts/art_1/session/ " +
		route + " " + route + "/ http://example.com/v1/artifacts/art_1/snapshot"
	if connect := cspDirective(w.Header().Get("Content-Security-Policy"), "connect-src"); connect != want {
		t.Errorf("connect-src with session and snapshot = %q", connect)
	}
	if raw := pageConfig(t, w); !bytes.Contains(raw, []byte(`"version":0`)) {
		t.Errorf("the page has no version 0: %s", raw)
	}
	// No comments route: no comments in the config and no source in the CSP.
	for _, o := range []artifacts.HostPageOptions{{}, {Comments: &artifacts.HostComments{}}} {
		cfg, w = servedConfig(t, h, token, o)
		raw := pageConfig(t, w)
		csp := w.Header().Get("Content-Security-Policy")
		connect := cspDirective(csp, "connect-src")
		if cfg.Comments != nil || bytes.Contains(raw, []byte(`"comments"`)) || strings.Contains(connect, "comments") || connect != "http://example.com/bridge http://example.com/bridge/confirm" ||
			strings.Contains(cspDirective(csp, "img-src"), "comments") {
			t.Errorf("no comments route: %+v, config %s, csp %q", cfg.Comments, raw, csp)
		}
	}
}
