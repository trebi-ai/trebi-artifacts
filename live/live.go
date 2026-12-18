// Package live watches a folder and streams the files that changed to the host pages.
package live

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
)

// Change names the files that changed in a folder.
type Change struct {
	Paths []string `json:"paths"`
}

// Watcher scans a folder and sends the paths that changed.
type Watcher struct {
	dir   string
	every time.Duration
}

// NewWatcher makes a watcher of dir that scans each every.
func NewWatcher(dir string, every time.Duration) *Watcher {
	return &Watcher{dir: dir, every: every}
}

// Run scans the folder each every and sends the sorted paths that it added, changed or
// removed. It skips artifacts.Skip paths and .build/. The folder must exist at the start; a
// later scan error skips that tick. It ends when ctx ends.
func (w *Watcher) Run(ctx context.Context, out chan<- Change) error {
	last, err := scan(w.dir)
	if err != nil {
		return err
	}
	tick := time.NewTicker(w.every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-tick.C:
			next, err := scan(w.dir)
			if err != nil {
				continue
			}
			var paths []string
			for p, s := range next {
				if old, ok := last[p]; !ok || old != s {
					paths = append(paths, p)
				}
			}
			for p := range last {
				if _, ok := next[p]; !ok {
					paths = append(paths, p)
				}
			}
			last = next
			if len(paths) == 0 {
				continue
			}
			sort.Strings(paths)
			select {
			case out <- Change{Paths: paths}:
			case <-ctx.Done():
				return nil
			}
		}
	}
}

// fileState is what the watcher sees of one file.
type fileState struct {
	size  int64
	mtime time.Time
}

// scan gives the path, the size and the mtime of each file of dir.
func scan(dir string) (map[string]fileState, error) {
	out := map[string]fileState{}
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(dir, p)
		if err != nil {
			return err
		}
		if d.IsDir() {
			if rel != "." && (d.Name() == ".build" || artifacts.Skip(rel)) {
				return filepath.SkipDir
			}
			return nil
		}
		if artifacts.Skip(rel) {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		out[rel] = fileState{size: info.Size(), mtime: info.ModTime()}
		return nil
	})
	return out, err
}

// Hub is the SSE stream of the changes of one folder. Each client gets each Change.
type Hub struct {
	mu      sync.Mutex
	clients map[chan Change]struct{}
}

// NewHub makes an empty hub.
func NewHub() *Hub {
	return &Hub{clients: map[chan Change]struct{}{}}
}

// ServeHTTP answers one SSE stream. It writes ": connected", then "event: files" and
// "data: {paths}" for each Send. It ends when the request ends.
func (h *Hub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "the connection does not flush", http.StatusInternalServerError)
		return
	}
	hdr := w.Header()
	hdr.Set("Content-Type", "text/event-stream")
	hdr.Set("Cache-Control", "no-cache")
	hdr.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	ch := make(chan Change, 1)
	h.mu.Lock()
	h.clients[ch] = struct{}{}
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.clients, ch)
		h.mu.Unlock()
	}()
	_, _ = fmt.Fprint(w, ": connected\n\n")
	flusher.Flush()
	for {
		select {
		case c := <-ch:
			raw, err := json.Marshal(c)
			if err != nil {
				continue
			}
			_, _ = fmt.Fprintf(w, "event: files\ndata: %s\n\n", raw)
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

// Send gives one change to each open stream. A full stream drops the change: the next
// change carries the paths again.
func (h *Hub) Send(c Change) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.clients {
		select {
		case ch <- c:
		default:
		}
	}
}

// Clients gives the number of open streams.
func (h *Hub) Clients() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.clients)
}
