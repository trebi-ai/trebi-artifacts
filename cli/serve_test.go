package cli

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// lineWriter gives each line of a writer to a channel, so a test can read
// what a running command prints.
type lineWriter struct {
	mu    sync.Mutex
	lines chan string
	buf   []byte
}

func newLineWriter() *lineWriter { return &lineWriter{lines: make(chan string, 16)} }

func (w *lineWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.buf = append(w.buf, p...)
	for {
		i := bytes.IndexByte(w.buf, '\n')
		if i < 0 {
			break
		}
		w.lines <- strings.TrimRight(string(w.buf[:i]), "\r")
		w.buf = w.buf[i+1:]
	}
	return len(p), nil
}

func TestCommandServe(t *testing.T) {
	t.Parallel()
	dir := write(t, map[string]string{"index.html": "<!doctype html><html><body>ok</body></html>"})
	out := newLineWriter()
	var errOut bytes.Buffer
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		done <- Command(Options{Stdout: out, Stderr: &errOut}).Run(ctx, []string{"trebi-artifacts", "serve", dir, "--addr", "127.0.0.1:0"})
	}()
	var hostURL string
	select {
	case line := <-out.lines:
		if !strings.HasPrefix(line, "host: ") {
			t.Fatalf("out %q", line)
		}
		hostURL = strings.TrimPrefix(line, "host: ")
	case <-time.After(10 * time.Second):
		t.Fatalf("serve did not print the host url: %s", errOut.String())
	}
	u, err := url.Parse(hostURL)
	if err != nil {
		t.Fatal(err)
	}
	cap := strings.Trim(strings.TrimPrefix(u.Path, "/h/"), "/")
	if cap == "" || u.Host == "" {
		t.Fatalf("host url %q", hostURL)
	}
	origin := u.Scheme + "://" + u.Host

	// The host page answers 200.
	res, err := http.Get(hostURL)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(res.Body)
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK || !strings.Contains(string(body), "trebi-host") {
		t.Fatalf("host page: status %d body %s", res.StatusCode, body)
	}
	// The content link keeps the page in its sandbox.
	res, err = http.Get(origin + "/a/" + cap + "/")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.Copy(io.Discard, res.Body)
	_ = res.Body.Close()
	csp := res.Header.Get("Content-Security-Policy")
	if res.StatusCode != http.StatusOK || !strings.Contains(csp, "sandbox allow-scripts") || strings.Contains(csp, "allow-same-origin") {
		t.Fatalf("content: status %d csp %q", res.StatusCode, csp)
	}

	// One change of a file sends one /_reload event.
	sse, err := http.Get(origin + "/_reload")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = sse.Body.Close() }()
	if sse.StatusCode != http.StatusOK || !strings.HasPrefix(sse.Header.Get("Content-Type"), "text/event-stream") {
		t.Fatalf("reload: status %d type %q", sse.StatusCode, sse.Header.Get("Content-Type"))
	}
	reader := bufio.NewReader(sse.Body)
	if line, err := reader.ReadString('\n'); err != nil || strings.TrimSpace(line) != ": connected" {
		t.Fatalf("first event %q err %v", line, err)
	}
	// Let the watcher take its first scan before the change.
	time.Sleep(700 * time.Millisecond)
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html><html><body>changed</body></html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	events := make(chan string, 1)
	go func() {
		name := ""
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				close(events)
				return
			}
			line = strings.TrimSpace(line)
			switch {
			case strings.HasPrefix(line, "event: "):
				name = strings.TrimPrefix(line, "event: ")
			case strings.HasPrefix(line, "data: ") && name == "files":
				events <- strings.TrimPrefix(line, "data: ")
				return
			}
		}
	}()
	select {
	case event, ok := <-events:
		if !ok || !strings.Contains(event, `"paths":["index.html"]`) {
			t.Fatalf("event %q ok %v", event, ok)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no files event")
	}

	cancel()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("serve did not stop on the context")
	}
}

func TestServeHostPageHasReload(t *testing.T) {
	t.Parallel()
	dir := write(t, map[string]string{"index.html": "<!doctype html><html><body>ok</body></html>"})
	out := newLineWriter()
	var errOut bytes.Buffer
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		done <- Command(Options{Stdout: out, Stderr: &errOut}).Run(ctx, []string{"trebi-artifacts", "serve", dir, "--addr", "127.0.0.1:0"})
	}()
	var hostURL string
	select {
	case line := <-out.lines:
		hostURL = strings.TrimPrefix(line, "host: ")
	case <-time.After(10 * time.Second):
		t.Fatalf("serve did not print the host url: %s", errOut.String())
	}
	res, err := http.Get(hostURL)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(res.Body)
	_ = res.Body.Close()
	if !strings.Contains(string(body), `"reload":"/_reload"`) {
		t.Fatalf("the host page has no reload URL: %s", body)
	}
	csp := res.Header.Get("Content-Security-Policy")
	if !strings.Contains(csp, "/_reload") {
		t.Fatalf("the CSP has no reload URL: %q", csp)
	}
	cancel()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("serve did not stop on the context")
	}
}
