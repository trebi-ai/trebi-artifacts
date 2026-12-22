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
	"reflect"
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
	// params holds the params of the last frame of each method.
	params map[string]json.RawMessage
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
				ID     int64           `json:"id"`
				Method string          `json:"method"`
				Params json.RawMessage `json:"params"`
			}
			if json.Unmarshal(bytes.TrimSuffix(line, []byte{0}), &m) != nil {
				return
			}
			f.mu.Lock()
			f.seen = append(f.seen, m.Method)
			f.params[m.Method] = m.Params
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

// fakeConn makes a conn on two pipes, with a fake server at the other end. The
// answers are by id. The test closes the pipes at its end.
func fakeConn(t *testing.T, answers map[string]string, events ...string) (*conn, *fakeServer) {
	t.Helper()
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
	t.Cleanup(func() {
		_ = cr.Close()
		_ = sw.Close()
		_ = sr.Close()
		_ = cw.Close()
	})
	f := &fakeServer{answers: answers, events: events, params: map[string]json.RawMessage{}}
	f.serve(t, sr, sw)
	return newConn(cr, cw, 5*time.Second), f
}

// paramsOf gives the params of the last frame of the method.
func (f *fakeServer) paramsOf(method string) json.RawMessage {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.params[method]
}

func TestConnFrames(t *testing.T) {
	t.Parallel()
	c, f := fakeConn(t, map[string]string{
		"1": `{"id":1,"result":{"ok":true}}`,
		"2": `{"id":2,"error":{"code":-32601,"message":"no method"}}`,
	}, `{"method":"Page.loadEventFired","params":{},"sessionId":"s1"}`)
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

// TestPNGClipFrames: a shot with a clip sends the clip to Page.captureScreenshot
// with captureBeyondViewport, and the scale to the device metrics. A clip with
// no area gives the error of step clip, and no frame goes out.
func TestPNGClipFrames(t *testing.T) {
	t.Parallel()
	c, f := fakeConn(t, nil)
	clip := &artifacts.Box{X: 10, Y: 20, W: 100, H: 50}
	if _, err := shot(c, "s1", artifacts.ShotOptions{Width: 1280, Height: 800, Scale: 2, Clip: clip}); err != nil {
		t.Fatal(err)
	}
	const want = `{
		"Emulation.setDeviceMetricsOverride": {"deviceScaleFactor": 2, "height": 800, "mobile": false, "width": 1280},
		"Page.captureScreenshot": {"captureBeyondViewport": true, "clip": {"height": 50, "scale": 1, "width": 100, "x": 10, "y": 20}, "format": "png"}
	}`
	var w map[string]any
	if err := json.Unmarshal([]byte(want), &w); err != nil {
		t.Fatal(err)
	}
	got := map[string]any{}
	for method := range w {
		var g any
		if err := json.Unmarshal(f.paramsOf(method), &g); err != nil {
			t.Fatalf("%s: %v", method, err)
		}
		got[method] = g
	}
	if !reflect.DeepEqual(got, w) {
		t.Errorf("params = %v, want %v", got, w)
	}
	f.mu.Lock()
	before := len(f.seen)
	f.mu.Unlock()
	_, err := shot(c, "s1", artifacts.ShotOptions{Clip: &artifacts.Box{W: 0, H: 50}})
	var e *Error
	if !errors.As(err, &e) || e.Step != "clip" {
		t.Errorf("err = %v, want the error of step clip", err)
	}
	f.mu.Lock()
	frames := len(f.seen) - before
	f.mu.Unlock()
	if frames != 0 {
		t.Errorf("a clip with no area sent %d frames", frames)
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
	// A clip of 100 by 50 at scale 2 gives a PNG of 200 by 100.
	png, err = b.PNG(context.Background(), srv.URL, artifacts.ShotOptions{Width: 200, Height: 100, Scale: 2, Clip: &artifacts.Box{X: 10, Y: 20, W: 100, H: 50}})
	if err != nil || !bytes.HasPrefix(png, []byte("\x89PNG")) {
		t.Fatalf("png with a clip: %v", err)
	}
	w, h = binary.BigEndian.Uint32(png[16:20]), binary.BigEndian.Uint32(png[20:24])
	if w != 200 || h != 100 {
		t.Errorf("the clip gives %dx%d, want 200x100", w, h)
	}
}
