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

// tree gives the files of dir as JSON: path → a mark that changes with the file.
func tree(dir string) ([]byte, error) {
	files, err := scan(dir)
	if err != nil {
		return nil, err
	}
	marks := make(map[string]string, len(files))
	for p, s := range files {
		marks[filepath.ToSlash(p)] = fmt.Sprintf("%d-%d", s.size, s.mtime.UnixNano())
	}
	return json.Marshal(marks)
}

// frame is one event of a stream: its name and its data as JSON.
type frame struct {
	name string
	data []byte
}

// Hub is the SSE stream of the changes of one folder. Each client gets each
// Change and each timeline. A client that connects gets the tree of the folder
// and the last timeline first.
type Hub struct {
	dir     string
	mu      sync.Mutex
	clients map[chan frame]struct{}
	// last is the JSON of the last timeline, or nil.
	last []byte
}

// NewHub makes an empty hub of the folder dir.
func NewHub(dir string) *Hub {
	return &Hub{dir: dir, clients: map[chan frame]struct{}{}}
}

// ServeHTTP answers one SSE stream. It writes ": connected", then the files of
// the folder as "event: tree" when it can read them, then the last timeline as "event: timeline" when the hub has one, then one event for each
// Send and each SendTimeline. It ends when the request ends.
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
	ch := make(chan frame, 1)
	h.mu.Lock()
	// The client is in the list before the lock ends, so a timeline that comes
	// later goes to its channel: the last one is read first and none is lost.
	h.clients[ch] = struct{}{}
	last := h.last
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.clients, ch)
		h.mu.Unlock()
	}()
	_, _ = fmt.Fprint(w, ": connected\n\n")
	flusher.Flush()
	if raw, err := tree(h.dir); err == nil {
		_, _ = fmt.Fprintf(w, "event: tree\ndata: %s\n\n", raw)
		flusher.Flush()
	}
	if last != nil {
		_, _ = fmt.Fprintf(w, "event: timeline\ndata: %s\n\n", last)
		flusher.Flush()
	}
	for {
		select {
		case f := <-ch:
			_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", f.name, f.data)
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

// Send gives one change to each open stream. A full stream drops the change: the next
// change carries the paths again.
func (h *Hub) Send(c Change) {
	raw, err := json.Marshal(c)
	if err != nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	h.give(frame{name: "files", data: raw})
}

// SendTimeline gives a timeline to each open stream and keeps it as the last
// timeline: a stream that connects later gets it first. A full stream drops the
// timeline: the next timeline carries the full list again.
func (h *Hub) SendTimeline(t artifacts.HostTimeline) {
	raw, err := json.Marshal(t)
	if err != nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	h.last = raw
	h.give(frame{name: "timeline", data: raw})
}

// give puts one frame on the channel of each open stream. The caller holds mu.
func (h *Hub) give(f frame) {
	for ch := range h.clients {
		select {
		case ch <- f:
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
