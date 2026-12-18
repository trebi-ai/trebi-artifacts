package live

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"testing"
	"time"
)

func write(t *testing.T, dir, name, body string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestWatcherReportsChangedPaths(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "a.txt", "one")
	write(t, dir, "b.txt", "one")
	if err := os.MkdirAll(filepath.Join(dir, ".build"), 0o700); err != nil {
		t.Fatal(err)
	}
	write(t, dir, ".build/x.txt", "skip")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ch := make(chan Change, 8)
	go func() { _ = NewWatcher(dir, 5*time.Millisecond).Run(ctx, ch) }()
	// The first tick sees no change.
	select {
	case c := <-ch:
		t.Fatalf("a change with no write: %+v", c)
	case <-time.After(30 * time.Millisecond):
	}
	write(t, dir, "a.txt", "two")
	write(t, dir, "c.txt", "new")
	if err := os.Remove(filepath.Join(dir, "b.txt")); err != nil {
		t.Fatal(err)
	}
	// A tick may fall between the writes, so each event is sorted and the union is the three.
	seen := map[string]bool{}
	deadline := time.After(2 * time.Second)
	for len(seen) < 3 {
		select {
		case c := <-ch:
			if !sort.StringsAreSorted(c.Paths) {
				t.Fatalf("an event is not sorted: %+v", c.Paths)
			}
			for _, p := range c.Paths {
				seen[p] = true
			}
		case <-deadline:
			t.Fatalf("paths %+v", seen)
		}
	}
	for _, p := range []string{"a.txt", "b.txt", "c.txt"} {
		if !seen[p] {
			t.Fatalf("no change of %s: %+v", p, seen)
		}
	}
	// No change sends nothing.
	select {
	case c := <-ch:
		t.Fatalf("a change with no write: %+v", c)
	case <-time.After(30 * time.Millisecond):
	}
	// A missing folder at the start is an error.
	if err := NewWatcher(filepath.Join(dir, "nope"), time.Millisecond).Run(ctx, ch); err == nil {
		t.Fatal("a missing folder gave no error")
	}
}

// streamWriter is a ResponseWriter that flushes and keeps the bytes.
type streamWriter struct {
	mu      sync.Mutex
	buf     bytes.Buffer
	flushed chan struct{}
}

func (w *streamWriter) Header() http.Header { return http.Header{} }
func (w *streamWriter) WriteHeader(int)     {}
func (w *streamWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.buf.Write(p)
}
func (w *streamWriter) Flush() {
	select {
	case w.flushed <- struct{}{}:
	default:
	}
}
func (w *streamWriter) String() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.buf.String()
}

func TestHubSendsFilesEvent(t *testing.T) {
	h := NewHub()
	w := &streamWriter{flushed: make(chan struct{}, 4)}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	r := httptest.NewRequest(http.MethodGet, "/_reload", nil).WithContext(ctx)
	done := make(chan struct{})
	go func() { h.ServeHTTP(w, r); close(done) }()
	<-w.flushed // : connected
	if h.Clients() != 1 {
		t.Fatalf("clients %d", h.Clients())
	}
	h.Send(Change{Paths: []string{"a.html"}})
	<-w.flushed
	cancel()
	<-done
	got := w.String()
	if !bytes.Contains([]byte(got), []byte(": connected\n\n")) ||
		!bytes.Contains([]byte(got), []byte("event: files\ndata: {\"paths\":[\"a.html\"]}\n\n")) {
		t.Fatalf("stream %q", got)
	}
	if h.Clients() != 0 {
		t.Fatalf("clients after the end %d", h.Clients())
	}
}
