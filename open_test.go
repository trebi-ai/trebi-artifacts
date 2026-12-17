package artifacts_test

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/trebi-ai/trebi-artifacts"
)

// readAll reads rc and closes it. A read error fails the test.
func readAll(t *testing.T, rc io.ReadCloser, err error) string {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := io.ReadAll(rc)
	_ = rc.Close()
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// openStep reads the result of OpenPage, OpenViewer, or OpenBoard and fails
// when the step does not serve the file.
func openStep(t *testing.T, h *artifacts.Host, step func(context.Context, string, int, string) (io.ReadCloser, artifacts.File, bool, error), p string) (string, artifacts.File) {
	t.Helper()
	rc, f, ok, err := step(context.Background(), "art_1", 0, p)
	if err != nil {
		t.Fatal(err)
	}
	if !ok {
		t.Fatalf("%s is not served by this step", p)
	}
	return readAll(t, rc, nil), f
}

func TestHostOpenPlainPage(t *testing.T) {
	h, _ := bundleHost(t, map[string]string{"index.html": "<html><body><p>hi</p></body></html>", "a.css": "p{}"}, artifacts.HostOptions{})
	ctx := context.Background()
	rc, f, err := h.Open(ctx, "art_1", 0, "", artifacts.OpenOpts{})
	body := readAll(t, rc, err)
	if f.Path != "index.html" || !strings.Contains(body, "<p>hi</p>") {
		t.Fatalf("open = %q %+v", body, f)
	}
	rc, f, err = h.Open(ctx, "art_1", 0, "a.css", artifacts.OpenOpts{})
	if css := readAll(t, rc, err); f.Path != "a.css" || css != "p{}" {
		t.Fatalf("css = %q %+v", css, f)
	}
	if _, _, ok, err := h.OpenPage(ctx, "art_1", 0, ""); ok || err != nil {
		t.Fatalf("page of a plain page: ok %v err %v", ok, err)
	}
	if _, _, ok, err := h.OpenViewer(ctx, "art_1", 0, ""); ok || err != nil {
		t.Fatalf("viewer of a plain page: ok %v err %v", ok, err)
	}
	if _, _, ok, err := h.OpenBoard(ctx, "art_1", 0, "index.html"); ok || err != nil {
		t.Fatalf("board of a plain page: ok %v err %v", ok, err)
	}
	if _, _, err := h.Open(ctx, "art_1", 9, "", artifacts.OpenOpts{}); !errors.Is(err, artifacts.ErrNotFound) {
		t.Fatalf("unknown version: %v", err)
	}
	if _, _, err := h.Open(ctx, "nope", 0, "", artifacts.OpenOpts{}); !errors.Is(err, artifacts.ErrNotFound) {
		t.Fatalf("unknown id: %v", err)
	}
}

func TestHostOpenViewer(t *testing.T) {
	h, _ := bundleHost(t, map[string]string{"notes.md": "# Title\n\nHello\n"}, artifacts.HostOptions{})
	ctx := context.Background()
	viewer, f := openStep(t, h, h.OpenViewer, "")
	if !strings.HasPrefix(f.MIME, "text/html") || !strings.Contains(viewer, "/_t/elements@1/doc.js") {
		t.Fatalf("viewer = %q %+v", viewer[:min(len(viewer), 200)], f)
	}
	entry, f := openStep(t, h, h.OpenViewer, artifacts.DocEntry)
	if f.Path != "notes.md" || !strings.Contains(entry, "Hello") {
		t.Fatalf("entry at doc.md = %q %+v", entry, f)
	}
	rc, _, err := h.Open(ctx, "art_1", 0, "", artifacts.OpenOpts{})
	if body := readAll(t, rc, err); body != viewer {
		t.Fatal("the empty path of a doc is not the viewer")
	}
	if _, _, ok, err := h.OpenViewer(ctx, "art_1", 0, "other.md"); ok || err != nil {
		t.Fatalf("another file: ok %v err %v", ok, err)
	}
	h.SetElements(nil)
	if _, _, ok, err := h.OpenViewer(ctx, "art_1", 0, ""); !ok || !errors.Is(err, artifacts.ErrNotFound) {
		t.Fatalf("no library: ok %v err %v", ok, err)
	}
}

func TestHostOpenBoard(t *testing.T) {
	h, _ := bundleHost(t, map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
		"b.html":      "<html><head></head><body>board</body></html>",
	}, artifacts.HostOptions{})
	ctx := context.Background()
	board, f := openStep(t, h, h.OpenBoard, "b.html")
	if f.Path != "b.html" || !strings.Contains(board, "/_t/elements@1/board.js") {
		t.Fatalf("board = %q %+v", board, f)
	}
	rc, _, err := h.Open(ctx, "art_1", 0, "b.html", artifacts.OpenOpts{})
	if body := readAll(t, rc, err); body != board {
		t.Fatal("Open does not serve the board page")
	}
	if _, _, ok, err := h.OpenPage(ctx, "art_1", 0, ""); ok || err != nil {
		t.Fatalf("page of a canvas: ok %v err %v", ok, err)
	}
}
