package artifacts_test

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/trebi-ai/trebi-artifacts"
)

// openLink reads one file of a link through OpenLink.
func openLink(t *testing.T, h *artifacts.Host, token, path string, o artifacts.OpenOpts) (string, artifacts.File) {
	t.Helper()
	rc, f, _, err := h.OpenLink(context.Background(), token, path, o)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rc.Close() }()
	raw, err := io.ReadAll(rc)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw), f
}

func TestOpenLink(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<p>plain</p>", "trebi.json": `{"type":"app","entry":"index.html"}`}, artifacts.HostOptions{})
	token := linkToken(t, h)
	if body, _ := openLink(t, h, token, "", artifacts.OpenOpts{}); body != "<p>plain</p>" {
		t.Fatalf("entry = %q", body)
	}
	if _, _, _, err := h.OpenLink(context.Background(), token, "nope.html", artifacts.OpenOpts{}); !errors.Is(err, artifacts.ErrNotFound) {
		t.Fatalf("missing: %v", err)
	}
	if _, _, _, err := h.OpenLink(context.Background(), "bad", "", artifacts.OpenOpts{}); !errors.Is(err, artifacts.ErrBadCap) {
		t.Fatalf("bad cap: %v", err)
	}
}

func TestOpenLinkTheme(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<!doctype html><html><head></head><body><p>x</p></body></html>"}, artifacts.HostOptions{})
	token := linkToken(t, h)
	body, f := openLink(t, h, token, "index.html", artifacts.OpenOpts{Theme: "dark"})
	if !strings.Contains(body, `data-theme="dark"`) {
		t.Fatalf("theme = %q", body)
	}
	if !strings.HasPrefix(f.MIME, "text/html") {
		t.Fatalf("mime = %q", f.MIME)
	}
	// The theme of the link wins over the stored page each time.
	body, _ = openLink(t, h, token, "index.html", artifacts.OpenOpts{Theme: "light"})
	if !strings.Contains(body, `data-theme="light"`) || strings.Contains(body, "dark") {
		t.Fatalf("theme light = %q", body)
	}
}

func TestOpenLinkDocViewer(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"doc"}`,
		"doc.md":     "# Title\n\nHello\n",
	}, artifacts.HostOptions{})
	token := linkToken(t, h)
	body, f := openLink(t, h, token, "", artifacts.OpenOpts{})
	if !strings.Contains(body, "<!--trebi:doc-->") && !strings.Contains(body, "Hello") {
		t.Fatalf("viewer = %q", body)
	}
	if !strings.HasPrefix(f.MIME, "text/html") || !f.Popups {
		t.Fatalf("file = %+v", f)
	}
	// The entry is served at its fixed name.
	if body, _ := openLink(t, h, token, "doc.md", artifacts.OpenOpts{}); body != "# Title\n\nHello\n" {
		t.Fatalf("doc.md = %q", body)
	}
}

func TestOpenLinkCanvas(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><head></head><body>board</body></html>",
	}, artifacts.HostOptions{})
	token := linkToken(t, h)
	body, f := openLink(t, h, token, "", artifacts.OpenOpts{})
	if !strings.Contains(body, "canvas") {
		t.Fatalf("viewer = %q", body)
	}
	if !f.Frames {
		t.Fatalf("file = %+v", f)
	}
	body, _ = openLink(t, h, token, "b.html", artifacts.OpenOpts{})
	if !strings.Contains(body, "/_t/elements@1/board.js") {
		t.Fatalf("board = %q", body)
	}
}
