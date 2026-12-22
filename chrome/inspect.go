package chrome

import (
	"context"
	"encoding/json"
	"fmt"
	neturl "net/url"
	"slices"
	"strings"
	"time"
)

// Viewport is one screen size of an inspection. A zero Scale is 1.
type Viewport struct {
	Name          string
	Width, Height int
	Scale         float64
	Mobile, Touch bool
}

// InspectOptions say how Inspect opens a page.
type InspectOptions struct {
	Viewports []Viewport
	// Routes are hash routes that go after the URL. "" is the URL. The default is [""].
	Routes []string
	// Themes are the color schemes "dark" and "light". The default is ["dark"].
	Themes []string
	// Probe is the URL of probe.js, relative to the URL. "" runs no probe.
	Probe string
	// Targets names the viewports that check touch targets.
	Targets map[string]bool
	// Shot is the route that gets one screenshot per viewport, in the first theme.
	Shot string
	// Wait is the limit of one page. The default is 15 seconds.
	Wait time.Duration
}

// ConsoleLine is an error that the page or the browser wrote.
type ConsoleLine struct {
	Level  string `json:"level"`
	Source string `json:"source"`
	Text   string `json:"text"`
	URL    string `json:"url,omitempty"`
	Line   int    `json:"line,omitempty"`
}

// Finding is one fault of a page. Kind is overflow, target, axe or not_ready
// from the probe, else console, exception or probe.
type Finding struct {
	Viewport string `json:"viewport"`
	Route    string `json:"route"`
	Theme    string `json:"theme"`
	Kind     string `json:"kind"`
	Impact   string `json:"impact,omitempty"`
	Rule     string `json:"rule,omitempty"`
	Target   string `json:"target,omitempty"`
	Message  string `json:"message"`
}

// PageResult is one page in one viewport, route and theme.
type PageResult struct {
	Viewport string        `json:"viewport"`
	Route    string        `json:"route"`
	Theme    string        `json:"theme"`
	PNG      []byte        `json:"-"`
	Findings []Finding     `json:"findings"`
	Console  []ConsoleLine `json:"console"`
	TookMS   int64         `json:"took_ms"`
}

// InspectResult has the pages in the order of viewport, theme and route.
type InspectResult struct {
	Browser string       `json:"browser"`
	Pages   []PageResult `json:"pages"`
}

// Inspect opens the page at url in each viewport, theme and route, with one
// start of the browser. It collects the errors of each page and the findings
// of the probe. Errors: an *Error of a step of the protocol, and the end of ctx.
func (b *Browser) Inspect(ctx context.Context, url string, o InspectOptions) (InspectResult, error) {
	var res InspectResult
	if len(o.Routes) == 0 {
		o.Routes = []string{""}
	}
	if len(o.Themes) == 0 {
		o.Themes = []string{"dark"}
	}
	if o.Wait <= 0 {
		o.Wait = 15 * time.Second
	}
	if o.Probe != "" {
		base, err := neturl.Parse(url)
		if err != nil {
			return res, err
		}
		probe, err := base.Parse(o.Probe)
		if err != nil {
			return res, err
		}
		o.Probe = probe.String()
	}
	in, err := b.start(ctx)
	if err != nil {
		return res, err
	}
	defer in.close()
	fail := func(err error) (InspectResult, error) {
		if ctx.Err() != nil {
			return res, ctx.Err()
		}
		return res, in.browserError(err)
	}
	raw, err := in.c.send("Browser.getVersion", nil)
	if err != nil {
		return fail(err)
	}
	var version struct {
		Product string `json:"product"`
	}
	if err := json.Unmarshal(raw, &version); err != nil {
		return fail(&Error{Step: "Browser.getVersion", Message: err.Error()})
	}
	res.Browser = version.Product
	for _, v := range o.Viewports {
		for i, theme := range o.Themes {
			for _, route := range o.Routes {
				page := PageResult{Viewport: v.Name, Route: route, Theme: theme, Findings: []Finding{}, Console: []ConsoleLine{}}
				target := url
				if route != "" {
					target += "#" + strings.TrimPrefix(route, "#")
				}
				start := time.Now()
				if err := in.inspect(&page, target, v, o, i == 0 && route == o.Shot); err != nil {
					return fail(err)
				}
				page.TookMS = time.Since(start).Milliseconds()
				res.Pages = append(res.Pages, page)
			}
		}
	}
	_, _ = in.c.send("Browser.close", nil)
	return res, nil
}

// inspect fills page from a new target at url, then closes the target.
func (in *instance) inspect(page *PageResult, url string, v Viewport, o InspectOptions, shoot bool) error {
	if v.Scale <= 0 {
		v.Scale = 1
	}
	var events []event
	in.c.sink = func(e event) { events = append(events, e) }
	defer func() { in.c.sink = nil }()
	end := time.Now().Add(o.Wait)
	s, err := in.open(url,
		command{"Log.enable", nil},
		command{"Emulation.setDeviceMetricsOverride", map[string]any{"width": v.Width, "height": v.Height, "deviceScaleFactor": v.Scale, "mobile": v.Mobile}},
		command{"Emulation.setTouchEmulationEnabled", map[string]any{"enabled": v.Touch}},
		command{"Emulation.setEmulatedMedia", map[string]any{"features": []any{map[string]any{"name": "prefers-color-scheme", "value": page.Theme}}}},
	)
	if err != nil {
		return err
	}
	if err := in.waitReady(s, time.Until(end)); err != nil {
		return err
	}
	if o.Probe != "" {
		if err := in.probe(s, page, o.Probe, o.Targets[v.Name], time.Until(end)); err != nil {
			return err
		}
	}
	if shoot {
		page.PNG, err = screenshot(in.c, s, map[string]any{
			"format": "png",
			"clip":   map[string]any{"x": 0, "y": 0, "width": v.Width, "height": v.Height, "scale": 1},
		})
		if err != nil {
			return err
		}
	}
	for _, e := range events {
		if e.Session == s {
			page.add(e, o.Probe)
		}
	}
	_, err = in.c.session(s, "Page.close", nil)
	return err
}

type exceptionDetails struct {
	Text      string `json:"text"`
	URL       string `json:"url"`
	Line      int    `json:"lineNumber"`
	Exception struct {
		Description string          `json:"description"`
		Value       json.RawMessage `json:"value"`
	} `json:"exception"`
}

// message is the text of the thrown value, else the text of the browser.
func (d exceptionDetails) message() string {
	switch {
	case d.Exception.Description != "":
		return d.Exception.Description
	case len(d.Exception.Value) > 0:
		return d.Text + " " + string(d.Exception.Value)
	}
	return d.Text
}

// probe imports the probe in the page and adds its findings. A probe that does
// not load or does not end within limit is a finding of kind probe.
func (in *instance) probe(s string, page *PageResult, url string, targets bool, limit time.Duration) error {
	ms := max(limit.Milliseconds(), 1000)
	quoted, err := json.Marshal(url)
	if err != nil {
		return err
	}
	expr := fmt.Sprintf(`Promise.race([
	import(%s).then((m) => m.probe({ targets: %t, axe: true, wait: %d })),
	new Promise((_, no) => setTimeout(() => no(new Error("the probe did not end in time")), %d)),
])`, quoted, targets, min(ms/2, 5000), ms)
	raw, err := in.c.session(s, "Runtime.evaluate", map[string]any{"expression": expr, "awaitPromise": true, "returnByValue": true})
	if err != nil {
		return err
	}
	var r struct {
		Result struct {
			Value struct {
				Findings []Finding `json:"findings"`
			} `json:"value"`
		} `json:"result"`
		Exception *exceptionDetails `json:"exceptionDetails"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return &Error{Step: "probe", Message: err.Error()}
	}
	found := r.Result.Value.Findings
	if r.Exception != nil {
		found = []Finding{{Kind: "probe", Message: r.Exception.message()}}
	}
	for _, f := range found {
		page.find(f)
	}
	return nil
}

func (p *PageResult) find(f Finding) {
	f.Viewport, f.Route, f.Theme = p.Viewport, p.Route, p.Theme
	p.Findings = append(p.Findings, f)
}

// add records an event that is an error of the page: a line of Console and a finding.
func (p *PageResult) add(e event, probe string) {
	var v struct {
		Type string `json:"type"`
		Args []struct {
			Value       json.RawMessage `json:"value"`
			Description string          `json:"description"`
		} `json:"args"`
		Stack struct {
			Frames []struct {
				URL  string `json:"url"`
				Line int    `json:"lineNumber"`
			} `json:"callFrames"`
		} `json:"stackTrace"`
		Exception exceptionDetails `json:"exceptionDetails"`
		Entry     struct {
			Source string `json:"source"`
			Level  string `json:"level"`
			Text   string `json:"text"`
			URL    string `json:"url"`
			Line   int    `json:"lineNumber"`
		} `json:"entry"`
	}
	if json.Unmarshal(e.Params, &v) != nil {
		return
	}
	kind := "console"
	var line ConsoleLine
	switch e.Method {
	case "Runtime.consoleAPICalled":
		if !slices.Contains([]string{"error", "assert"}, v.Type) {
			return
		}
		parts := make([]string, 0, len(v.Args))
		for _, a := range v.Args {
			var text string
			if json.Unmarshal(a.Value, &text) != nil {
				if text = a.Description; text == "" {
					text = string(a.Value)
				}
			}
			parts = append(parts, text)
		}
		line = ConsoleLine{Level: v.Type, Source: "console", Text: strings.Join(parts, " ")}
		if f := v.Stack.Frames; len(f) > 0 {
			line.URL, line.Line = f[0].URL, f[0].Line+1
		}
	case "Runtime.exceptionThrown":
		kind = "exception"
		d := v.Exception
		line = ConsoleLine{Level: "error", Source: "exception", Text: d.message(), URL: d.URL, Line: d.Line + 1}
	case "Log.entryAdded":
		l := v.Entry
		// The browser asks for the icon on its own. The probe has its own finding.
		if l.Level != "error" || strings.HasSuffix(l.URL, "/favicon.ico") || (probe != "" && l.URL == probe) {
			return
		}
		line = ConsoleLine{Level: l.Level, Source: l.Source, Text: l.Text, URL: l.URL}
		if l.Line > 0 {
			line.Line = l.Line + 1
		}
	default:
		return
	}
	p.Console = append(p.Console, line)
	p.find(Finding{Kind: kind, Rule: line.Source, Target: line.URL, Message: line.Text})
}
