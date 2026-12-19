package chrome

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
)

// fakeServer answers the frames of one conn from the other end of two pipes.
type fakeServer struct {
	mu      sync.Mutex
	answers map[string]string
	events  []string
	seen    []string
}

func (f *fakeServer) serve(t *testing.T, r *os.File, w *os.File) {
	t.Helper()
	go func() {
		br := bufio.NewReader(r)
		for {
			line, err := br.ReadBytes(0)
			if err != nil {
				return
			}
			var m struct {
				ID     int64  `json:"id"`
				Method string `json:"method"`
			}
			if json.Unmarshal(bytes.TrimSuffix(line, []byte{0}), &m) != nil {
				return
			}
			f.mu.Lock()
			f.seen = append(f.seen, m.Method)
			f.mu.Unlock()
			for _, ev := range f.events {
				_, _ = w.Write(append([]byte(ev), 0))
			}
			answer, ok := f.answers[fmt.Sprint(m.ID)]
			if !ok {
				answer = `{"id":` + fmt.Sprint(m.ID) + `,"result":{}}`
			}
			_, _ = w.Write(append([]byte(answer), 0))
		}
	}()
}

func TestConnFrames(t *testing.T) {
	t.Parallel()
	// The client writes to cw and reads from cr; the fake server reads cw
	// through sr and writes to sw.
	cr, sw, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	sr, cw, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = cr.Close()
		_ = sw.Close()
		_ = sr.Close()
		_ = cw.Close()
	}()
	f := &fakeServer{answers: map[string]string{
		"1": `{"id":1,"result":{"ok":true}}`,
		"2": `{"id":2,"error":{"code":-32601,"message":"no method"}}`,
	}, events: []string{`{"method":"Page.loadEventFired","params":{},"sessionId":"s1"}`}}
	f.serve(t, sr, sw)
	c := newConn(cr, cw, 5*time.Second)
	raw, err := c.send("Test.one", nil)
	if err != nil {
		t.Fatal(err)
	}
	if string(raw) != `{"ok":true}` {
		t.Errorf("result = %s", raw)
	}
	if _, err := c.send("Test.two", nil); err == nil {
		t.Error("an error answer must fail")
	} else {
		var e *Error
		if !errors.As(err, &e) || e.Step != "Test.two" || e.Message != "no method" {
			t.Errorf("err = %v", err)
		}
	}
	raw, err = c.session("s1", "Test.three", map[string]any{"x": 1})
	if err != nil || string(raw) != "{}" {
		t.Fatalf("three = %s, %v", raw, err)
	}
	// The event that came before the answer is in the channel.
	select {
	case ev := <-c.events():
		if ev.Method != "Page.loadEventFired" || ev.Session != "s1" {
			t.Errorf("event = %+v", ev)
		}
	case <-time.After(time.Second):
		t.Error("no event")
	}
	want := []string{"Test.one", "Test.two", "Test.three"}
	f.mu.Lock()
	seen := append([]string(nil), f.seen...)
	f.mu.Unlock()
	if fmt.Sprint(seen) != fmt.Sprint(want) {
		t.Errorf("seen = %v, want %v", seen, want)
	}
}

func TestChromeLive(t *testing.T) {
	if os.Getenv("TREBI_CHROME_LIVE") != "1" {
		t.Skip("set TREBI_CHROME_LIVE=1 to run against a browser")
	}
	path, err := FindBrowser()
	if err != nil {
		t.Skip("no Chrome or Chromium on this machine")
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<!doctype html><html><head><style>body{margin:0;width:200px;height:100px;background:#f00}</style></head><body></body></html>")
	}))
	defer srv.Close()
	b := New(path, Options{Timeout: time.Minute, Wait: 30 * time.Second})
	pdf, err := b.PDF(context.Background(), srv.URL, artifacts.PrintOptions{Paper: "letter"})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(pdf, []byte("%PDF")) {
		t.Fatalf("pdf starts with %q", pdf[:8])
	}
	png, err := b.PNG(context.Background(), srv.URL, artifacts.ShotOptions{Width: 200, Height: 100, Scale: 2})
	if err != nil {
		t.Fatal(err)
	}
	if len(png) < 24 || !bytes.HasPrefix(png, []byte("\x89PNG")) {
		t.Fatalf("png starts with %q", png[:8])
	}
	w, h := binary.BigEndian.Uint32(png[16:20]), binary.BigEndian.Uint32(png[20:24])
	if w != 400 || h != 200 {
		t.Errorf("png is %dx%d, want 400x200", w, h)
	}
	// A page that asks for print waits for data-print-ready.
	srv.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<!doctype html><html data-print-wait><head><script>setTimeout(()=>document.documentElement.setAttribute('data-print-ready',''),300)</script></head><body>ok</body></html>")
	})
	png, err = b.PNG(context.Background(), srv.URL, artifacts.ShotOptions{Width: 200, Height: 100, Scale: 1})
	if err != nil || !bytes.HasPrefix(png, []byte("\x89PNG")) {
		t.Fatalf("png after print wait: %v", err)
	}
}
