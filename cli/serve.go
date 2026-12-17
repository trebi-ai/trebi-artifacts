package cli

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync"
	"time"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts"
	"github.com/trebi-ai/trebi-artifacts/dirstore"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

const serveArgs = "<dir> [--addr 127.0.0.1:0] [--open]"

// serveCommand serves a folder with the public host page, the runtime, the
// sandboxed content link, and the bridge. It has no handlers, so the bridge
// answers hello and saves downloads; a page that asks for another capability
// gets not_declared.
func (a *app) serveCommand() *cli.Command {
	return &cli.Command{
		Name:      "serve",
		Usage:     "Serve a folder with the public host page and a local bridge",
		ArgsUsage: serveArgs,
		Flags: []cli.Flag{
			&cli.StringFlag{Name: "addr", Value: "127.0.0.1:0", Usage: "the address that the server listens on"},
			&cli.BoolFlag{Name: "open", Usage: "open the host page in the browser"},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			dir, err := a.folder(cmd)
			if err != nil {
				return err
			}
			if info, err := os.Stat(dir); err != nil || !info.IsDir() {
				a.printErr(fmt.Errorf("%s is not a folder", dir))
				return exit(1)
			}
			ln, err := net.Listen("tcp", cmd.String("addr"))
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			defer func() { _ = ln.Close() }()
			lib := a.elements
			if lib == nil {
				if lib, err = elements.New(elements.FS()); err != nil {
					a.printErr(err)
					return exit(1)
				}
			}
			key := make([]byte, 32)
			if _, err := rand.Read(key); err != nil {
				a.printErr(err)
				return exit(1)
			}
			h, err := artifacts.NewHost(dirstore.NewBundle(dir, "local"), key, artifacts.HostOptions{Elements: lib})
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			l, err := h.Link(ctx, "local", 1, "serve", 0)
			if err != nil {
				a.printErr(err)
				return exit(1)
			}
			hub := &reloadHub{clients: map[chan struct{}]struct{}{}}
			mux := http.NewServeMux()
			mux.Handle("/", h.Handler())
			mux.HandleFunc("/_reload", hub.serve)
			srv := &http.Server{Handler: mux}
			go func() {
				<-ctx.Done()
				_ = srv.Close()
			}()
			hostURL := "http://" + ln.Addr().String() + l.HostURL
			a.printf("host: %s\n", hostURL)
			if cmd.Bool("open") {
				openBrowser(hostURL)
			}
			go hub.watch(ctx, dir)
			if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				a.printErr(err)
				return exit(1)
			}
			return nil
		},
	}
}

// openBrowser opens url in the browser of the machine. A failure has nowhere
// to go: the person still has the address on the command line.
func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

// fileState is what the watcher sees of one file.
type fileState struct {
	size  int64
	mtime time.Time
}

// reloadHub holds the open SSE streams of /_reload.
type reloadHub struct {
	mu      sync.Mutex
	clients map[chan struct{}]struct{}
}

// serve answers one SSE stream. It sends an event for each change of the
// folder and ends when the request ends.
func (h *reloadHub) serve(w http.ResponseWriter, r *http.Request) {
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
	ch := make(chan struct{}, 1)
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
		case <-ch:
			_, _ = fmt.Fprintf(w, "data: %d\n\n", time.Now().UnixMilli())
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

// fire sends one event to each open stream.
func (h *reloadHub) fire() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.clients {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
}

// watch polls the folder every 500 ms and fires when a path, a size, or an
// mtime changes. It ends when ctx ends.
func (h *reloadHub) watch(ctx context.Context, dir string) {
	last, err := scanFolder(dir)
	if err != nil {
		return
	}
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			next, err := scanFolder(dir)
			if err != nil || maps.Equal(last, next) {
				continue
			}
			last = next
			h.fire()
		}
	}
}

// scanFolder gives the path, the size, and the mtime of each file of dir.
func scanFolder(dir string) (map[string]fileState, error) {
	out := map[string]fileState{}
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(dir, p)
		if err != nil {
			return err
		}
		out[rel] = fileState{size: info.Size(), mtime: info.ModTime()}
		return nil
	})
	return out, err
}
