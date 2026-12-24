// Package chrome drives a headless Chrome or Chromium of the machine through
// the DevTools protocol on a pipe. It prints a PDF, takes a PNG, and inspects a
// page that a host serves. It has no store and no accounts.
package chrome

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
)

// Options are the timeouts of a render.
type Options struct {
	// Timeout is the limit of one read of the protocol. The default is 30 seconds.
	Timeout time.Duration
	// Wait is how long the page gets to be ready. The default is 20 seconds.
	Wait time.Duration
}

// Browser renders pages with one Chrome or Chromium.
type Browser struct {
	path    string
	timeout time.Duration
	wait    time.Duration
}

// New makes a browser at the path of its executable.
func New(path string, o Options) *Browser {
	if o.Timeout <= 0 {
		o.Timeout = 30 * time.Second
	}
	if o.Wait <= 0 {
		o.Wait = 20 * time.Second
	}
	return &Browser{path: path, timeout: o.Timeout, wait: o.Wait}
}

// FindBrowser gives the path of Chrome or Chromium of the machine: the first
// name on PATH, else the app of macOS. A machine with no browser gives
// artifacts.ErrNoRenderer.
func FindBrowser() (string, error) {
	for _, name := range []string{"google-chrome", "chromium", "chromium-browser", "chrome", "microsoft-edge"} {
		if p, err := exec.LookPath(name); err == nil {
			return p, nil
		}
	}
	if runtime.GOOS == "darwin" {
		for _, app := range []string{"Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"} {
			p := filepath.Join("/Applications", app+".app", "Contents", "MacOS", app)
			if _, err := os.Stat(p); err == nil {
				return p, nil
			}
		}
	}
	return "", artifacts.ErrNoRenderer
}

// Error is a failure of a step of the protocol, with the text of the browser.
type Error struct {
	Step    string
	Message string
}

func (e *Error) Error() string { return e.Step + ": " + e.Message }

// PDF prints the page at url. letter and a4 name the paper; css uses the
// @page size of the page and no margin.
func (b *Browser) PDF(ctx context.Context, url string, o artifacts.PrintOptions) ([]byte, error) {
	return b.render(ctx, url, func(c *conn, s string) ([]byte, error) {
		p := map[string]any{"printBackground": true, "landscape": o.Landscape}
		switch o.Paper {
		case "a4":
			p["paperWidth"], p["paperHeight"] = 8.27, 11.69
		case "css":
			p["preferCSSPageSize"] = true
			p["marginTop"], p["marginBottom"], p["marginLeft"], p["marginRight"] = 0, 0, 0, 0
		default:
			p["paperWidth"], p["paperHeight"] = 8.5, 11
		}
		raw, err := c.session(s, "Page.printToPDF", p)
		if err != nil {
			return nil, err
		}
		var r struct {
			Data string `json:"data"`
		}
		if err := json.Unmarshal(raw, &r); err != nil {
			return nil, &Error{Step: "Page.printToPDF", Message: err.Error()}
		}
		return base64.StdEncoding.DecodeString(r.Data)
	})
}

// PNG shoots the page at url. See shot for the options.
func (b *Browser) PNG(ctx context.Context, url string, o artifacts.ShotOptions) ([]byte, error) {
	return b.render(ctx, url, func(c *conn, s string) ([]byte, error) { return shot(c, s, o) })
}

// shot takes the PNG of the page of the session. The shot is Width by Height
// at Scale; the default is 1280 by 800 at 1. Full shoots the whole page. Clip
// shoots only that part of the page, in CSS pixels and also beyond the
// viewport: the output is Clip.W*Scale by Clip.H*Scale pixels. Errors: an
// *Error of step clip when the clip has no area.
func shot(c *conn, s string, o artifacts.ShotOptions) ([]byte, error) {
	if o.Clip != nil && (o.Clip.W <= 0 || o.Clip.H <= 0) {
		return nil, &Error{Step: "clip", Message: "the clip has no area"}
	}
	width, height := o.Width, o.Height
	if width <= 0 {
		width = 1280
	}
	if height <= 0 {
		height = 800
	}
	scale := o.Scale
	if scale <= 0 {
		scale = 1
	}
	metrics := map[string]any{"width": width, "height": height, "deviceScaleFactor": scale, "mobile": false}
	if _, err := c.session(s, "Emulation.setDeviceMetricsOverride", metrics); err != nil {
		return nil, err
	}
	capture := map[string]any{"format": "png"}
	clip := map[string]any{"x": 0, "y": 0, "width": width, "height": height, "scale": 1}
	if o.Full {
		raw, err := c.session(s, "Page.getLayoutMetrics", nil)
		if err != nil {
			return nil, err
		}
		var m struct {
			CSS struct {
				Height float64 `json:"height"`
			} `json:"cssContentSize"`
		}
		if err := json.Unmarshal(raw, &m); err != nil {
			return nil, &Error{Step: "Page.getLayoutMetrics", Message: err.Error()}
		}
		if m.CSS.Height > 0 {
			metrics["height"] = m.CSS.Height
			clip["height"] = m.CSS.Height
		}
		if _, err := c.session(s, "Emulation.setDeviceMetricsOverride", metrics); err != nil {
			return nil, err
		}
		capture["captureBeyondViewport"] = true
	}
	if o.Clip != nil {
		clip = map[string]any{"x": o.Clip.X, "y": o.Clip.Y, "width": o.Clip.W, "height": o.Clip.H, "scale": 1}
		capture["captureBeyondViewport"] = true
	}
	capture["clip"] = clip
	return screenshot(c, s, capture)
}

// screenshot runs Page.captureScreenshot and gives the bytes of the picture.
func screenshot(c *conn, s string, params map[string]any) ([]byte, error) {
	raw, err := c.session(s, "Page.captureScreenshot", params)
	if err != nil {
		return nil, err
	}
	var r struct {
		Data string `json:"data"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, &Error{Step: "Page.captureScreenshot", Message: err.Error()}
	}
	return base64.StdEncoding.DecodeString(r.Data)
}

// render starts the browser, opens one target at url, waits until the page is
// ready, and runs shot.
func (b *Browser) render(ctx context.Context, url string, shot func(*conn, string) ([]byte, error)) ([]byte, error) {
	in, err := b.start(ctx)
	if err != nil {
		return nil, err
	}
	defer in.close()
	s, err := in.open(url)
	if err != nil {
		return nil, in.browserError(err)
	}
	if err := in.waitReady(s, b.wait); err != nil {
		return nil, in.browserError(err)
	}
	body, err := shot(in.c, s)
	if err != nil {
		return body, in.browserError(err)
	}
	_, _ = in.c.send("Browser.close", nil)
	return body, nil
}

// instance is one start of the browser, with its own profile.
type instance struct {
	c      *conn
	stderr lockedText
	close  func() // stops the browser and removes its profile
}

// lockedText is the text of a browser that can still write.
type lockedText struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *lockedText) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *lockedText) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.String()
}

func (b *Browser) start(ctx context.Context) (*instance, error) {
	dir, err := os.MkdirTemp("", "trebi-chrome-")
	if err != nil {
		return nil, err
	}
	remove := func() { _ = os.RemoveAll(dir) }
	// Chrome reads commands from fd 3 and writes answers to fd 4.
	cr, cw, err := os.Pipe()
	if err != nil {
		remove()
		return nil, err
	}
	sr, sw, err := os.Pipe()
	if err != nil {
		_ = cr.Close()
		_ = cw.Close()
		remove()
		return nil, err
	}
	cmd := exec.CommandContext(ctx, b.path, "--headless=new", "--remote-debugging-pipe",
		"--no-first-run", "--no-default-browser-check",
		// A new profile can wait on the system keychain, and no page loads.
		"--use-mock-keychain", "--user-data-dir="+dir, "about:blank")
	cmd.ExtraFiles = []*os.File{cr, sw}
	in := &instance{}
	cmd.Stderr = &in.stderr
	if err := cmd.Start(); err != nil {
		_ = cr.Close()
		_ = cw.Close()
		_ = sr.Close()
		_ = sw.Close()
		remove()
		return nil, fmt.Errorf("%s did not start: %w", b.path, err)
	}
	// The child has its own copies; the parent keeps only its ends.
	_ = cr.Close()
	_ = sw.Close()
	in.c = newConn(sr, cw, b.timeout)
	in.close = func() {
		_ = cmd.Process.Kill()
		_, _ = cmd.Process.Wait()
		_ = sr.Close()
		_ = cw.Close()
		remove()
	}
	return in, nil
}

// command is one command of a target session.
type command struct {
	method string
	params any
}

// open makes a new target, runs setup in its session, and goes to url. It
// gives the session.
func (in *instance) open(url string, setup ...command) (string, error) {
	raw, err := in.c.send("Target.createTarget", map[string]any{"url": "about:blank"})
	if err != nil {
		return "", err
	}
	var target struct {
		ID string `json:"targetId"`
	}
	if err := json.Unmarshal(raw, &target); err != nil || target.ID == "" {
		return "", &Error{Step: "Target.createTarget", Message: "no target"}
	}
	raw, err = in.c.send("Target.attachToTarget", map[string]any{"targetId": target.ID, "flatten": true})
	if err != nil {
		return "", err
	}
	var attach struct {
		ID string `json:"sessionId"`
	}
	if err := json.Unmarshal(raw, &attach); err != nil || attach.ID == "" {
		return "", &Error{Step: "Target.attachToTarget", Message: "no session"}
	}
	steps := append([]command{{"Page.enable", nil}, {"Network.enable", nil}, {"Runtime.enable", nil}}, setup...)
	steps = append(steps, command{"Page.navigate", map[string]any{"url": url}})
	for _, step := range steps {
		if _, err := in.c.session(attach.ID, step.method, step.params); err != nil {
			return "", err
		}
	}
	return attach.ID, nil
}

// waitReady waits until the document is complete, then 750 ms with no network
// request, then, when the page asks for it, for data-print-ready. The whole
// wait is at most limit. A headless target that nobody looks at sends no load
// event, so the ready state of the document is the signal.
func (in *instance) waitReady(s string, limit time.Duration) error {
	c := in.c
	deadline := time.Now().Add(limit)
	for {
		raw, err := c.session(s, "Runtime.evaluate", map[string]any{
			"expression": "document.readyState === 'complete'", "returnByValue": true,
		})
		if err != nil {
			return err
		}
		var r struct {
			Result struct {
				Value bool `json:"value"`
			} `json:"result"`
		}
		if json.Unmarshal(raw, &r) == nil && r.Result.Value {
			break
		}
		if time.Now().After(deadline) {
			return &Error{Step: "ready", Message: "the page was not ready in time"}
		}
		time.Sleep(50 * time.Millisecond)
	}
	last := time.Now()
	for time.Since(last) < 750*time.Millisecond {
		if time.Now().After(deadline) {
			return &Error{Step: "ready", Message: "the network did not get quiet in time"}
		}
		select {
		case ev := <-c.events():
			if ev.Session == s && ev.Method == "Network.requestWillBeSent" {
				last = time.Now()
			}
		case <-time.After(50 * time.Millisecond):
		}
	}
	raw, err := c.session(s, "Runtime.evaluate", map[string]any{
		"expression": "document.documentElement.hasAttribute('data-print-wait')", "returnByValue": true,
	})
	if err != nil {
		return err
	}
	var r struct {
		Result struct {
			Value bool `json:"value"`
		} `json:"result"`
	}
	if json.Unmarshal(raw, &r) != nil || !r.Result.Value {
		return nil
	}
	deadline = time.Now().Add(limit)
	for {
		raw, err := c.session(s, "Runtime.evaluate", map[string]any{
			"expression": "document.documentElement.hasAttribute('data-print-ready')", "returnByValue": true,
		})
		if err != nil {
			return err
		}
		r.Result.Value = false
		if json.Unmarshal(raw, &r) == nil && r.Result.Value {
			return nil
		}
		if time.Now().After(deadline) {
			return nil
		}
		time.Sleep(100 * time.Millisecond)
	}
}

// browserError adds the text of the browser to a protocol error.
func (in *instance) browserError(err error) error {
	stderr := in.stderr.String()
	if stderr == "" {
		return err
	}
	var e *Error
	if errors.As(err, &e) {
		return &Error{Step: e.Step, Message: e.Message + ": " + strings.TrimSpace(stderr)}
	}
	return fmt.Errorf("%w: %s", err, strings.TrimSpace(stderr))
}

// conn is the pipe client of the DevTools protocol: NUL-separated JSON
// frames, an id for each command, and events that come between the answers.
type conn struct {
	f       *os.File
	r       *bufio.Reader
	w       io.Writer
	timeout time.Duration
	mu      sync.Mutex
	next    int64
	evs     chan event
	// sink, when set, gets each event, also one that evs drops.
	sink func(event)
}

type event struct {
	Session string
	Method  string
	Params  json.RawMessage
}

type frame struct {
	ID      *int64          `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *frameError     `json:"error"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
	Session string          `json:"sessionId"`
}

type frameError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func newConn(r *os.File, w io.Writer, timeout time.Duration) *conn {
	return &conn{
		f:       r,
		r:       bufio.NewReaderSize(r, 64<<10),
		w:       w,
		timeout: timeout,
		evs:     make(chan event, 4096),
	}
}

// send sends a command of the browser and gives its result.
func (c *conn) send(method string, params any) (json.RawMessage, error) {
	return c.session("", method, params)
}

// session sends a command of the target session and gives its result.
func (c *conn) session(session, method string, params any) (json.RawMessage, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.next++
	id := c.next
	msg := map[string]any{"id": id, "method": method, "params": params}
	if session != "" {
		msg["sessionId"] = session
	}
	raw, err := json.Marshal(msg)
	if err != nil {
		return nil, err
	}
	if _, err := c.w.Write(append(raw, 0)); err != nil {
		return nil, &Error{Step: method, Message: err.Error()}
	}
	for {
		m, err := c.readFrame()
		if err != nil {
			return nil, err
		}
		if m.ID != nil && *m.ID == id {
			if m.Error != nil {
				return nil, &Error{Step: method, Message: m.Error.Message}
			}
			return m.Result, nil
		}
		if m.Method != "" {
			ev := event{Session: m.Session, Method: m.Method, Params: m.Params}
			if c.sink != nil {
				c.sink(ev)
			}
			select {
			case c.evs <- ev:
			default:
			}
		}
	}
}

// events gives the channel of the events that come between two answers.
func (c *conn) events() <-chan event { return c.evs }

// readFrame reads one NUL-terminated frame of the browser.
func (c *conn) readFrame() (frame, error) {
	var m frame
	if c.f != nil {
		_ = c.f.SetReadDeadline(time.Now().Add(c.timeout))
	}
	line, err := c.r.ReadBytes(0)
	if err != nil {
		if errors.Is(err, os.ErrDeadlineExceeded) {
			return m, &Error{Step: "read", Message: "the browser did not answer in time"}
		}
		return m, err
	}
	line = bytes.TrimSuffix(line, []byte{0})
	if err := json.Unmarshal(line, &m); err != nil {
		return m, &Error{Step: "read", Message: "a bad frame from the browser: " + err.Error()}
	}
	return m, nil
}
