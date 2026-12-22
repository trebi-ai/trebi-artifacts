package artifacts

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/trebi-ai/trebi-artifacts/contract"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

func TestParseRefresh(t *testing.T) {
	t.Parallel()
	cases := map[string]bool{
		"@every 1m":   true,
		"@every 30s":  false,
		"@every 24h":  true,
		"0 9 * * 1-5": true,
		"0 9 * *":     false,
		"not a cron":  false,
		"@every 1m x": false,
		"0 0 0 * * *": false,
	}
	for spec, ok := range cases {
		if err := ParseRefresh(spec); (err == nil) != ok {
			t.Errorf("ParseRefresh(%q) = %v, want ok=%v", spec, err, ok)
		}
	}
}

func TestCheck(t *testing.T) {
	t.Parallel()
	lib, err := elements.New(elements.FS())
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name  string
		files map[string]string
		opts  CheckOptions
		want  Report
		err   string
	}{
		{
			name:  "single html",
			files: map[string]string{"report.html": "<p>ok</p>"},
			want:  Report{Kind: KindHTML, Entry: "report.html", Tier: TierA, Files: 1},
		},
		{
			name: "connectors manifest",
			files: map[string]string{
				"index.html": "<p>ok</p>",
				"trebi.json": `{"type":"app","entry":"index.html","capabilities":{"connectors":{"read":[{"connection":"c","operation":"o"}]}}}`,
			},
			want: Report{Kind: KindApp, Entry: "index.html", Tier: TierC, Uses: []string{"trebi.use"},
				Capabilities: []Capability{CapConnectors}, Files: 2},
		},
		{
			name:  "claude use",
			files: map[string]string{"index.html": `<p>ok</p><script>window.claude.use("x")</script>`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"claude.use"}, Files: 1},
		},
		{
			name: "icon not in the bundle",
			files: map[string]string{
				"index.html": "<p>ok</p>",
				"trebi.json": `{"type":"app","entry":"index.html","icon":"logo.png"}`,
			},
			err: "manifest.icon",
		},
		{
			name: "doc",
			files: map[string]string{
				"trebi.json": `{"type":"doc"}`,
				"doc.md":     "# Title\n",
			},
			want: Report{Kind: KindDoc, Entry: DocEntry, Tier: TierB, Files: 2},
		},
		{
			name:  "prose mentions runtime",
			files: map[string]string{"index.html": `<p>scripts only from /_t/</p><code>claude.use(name)</code>`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierA, Files: 1},
		},
		{
			name:  "comment mentions claude",
			files: map[string]string{"index.html": `<!-- window.claude -->`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierA, Files: 1},
		},
		{
			name: "css calls claude",
			files: map[string]string{
				"index.html": "<p>ok</p>",
				"a.css":      "/* claude.use( */",
			},
			want: Report{Kind: KindHTML, Entry: "index.html", Tier: TierA, Files: 2},
		},
		{
			name: "markdown mentions claude",
			files: map[string]string{
				"index.html": "<p>ok</p>",
				"notes.md":   "claude.use(",
			},
			want: Report{Kind: KindHTML, Entry: "index.html", Tier: TierA, Files: 2},
		},
		{
			name:  "script src runtime",
			files: map[string]string{"index.html": `<script type="module" src="/_t/elements@1/trebi.js"></script>`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"trebi.use"}, Files: 1},
		},
		{
			name:  "link href runtime",
			files: map[string]string{"index.html": `<link rel="stylesheet" href="/_t/elements@1/theme.css">`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"trebi.use"}, Files: 1},
		},
		{
			name:  "onclick claude",
			files: map[string]string{"index.html": `<button onclick="claude.use('x')">Go</button>`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"claude.use"}, Files: 1},
		},
		{
			name:  "text/plain script",
			files: map[string]string{"index.html": `<script type="text/plain">import "/_t/x.js"; claude.use(1)</script>`},
			want:  Report{Kind: KindHTML, Entry: "index.html", Tier: TierA, Files: 1},
		},
		{
			name: "js file runtime import",
			files: map[string]string{
				"index.html": "<p>ok</p>",
				"app.js":     `import "/_t/elements@1/index.js";`,
			},
			want: Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"trebi.use"}, Files: 2},
		},
		{
			name: "two files load runtime",
			files: map[string]string{
				"index.html": `<script src="/_t/elements@1/trebi.js"></script>`,
				"other.html": `<script src="/_t/elements@1/trebi.js"></script>`,
			},
			want: Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"trebi.use"}, Files: 2},
		},
		{
			name:  "reserved path",
			files: map[string]string{"_t/x": "x"},
			err:   "path",
		},
		{
			name:  "too many bytes",
			files: map[string]string{"a": "12345"},
			opts:  CheckOptions{MaxBytes: 1},
			err:   "bytes",
		},
	}
	for _, c := range cases {
		fsys := fstest.MapFS{}
		var bytes int64
		for p, body := range c.files {
			fsys[p] = &fstest.MapFile{Data: []byte(body)}
			bytes += int64(len(body))
		}
		c.want.Bytes = bytes
		got, err := Check(context.Background(), fsys, c.opts)
		if c.err != "" {
			if err == nil || !strings.Contains(err.Error(), c.err) {
				t.Errorf("%s: err = %v, want %q", c.name, err, c.err)
			}
			var limit *LimitError
			var inv *InvalidError
			if c.err == "bytes" && !errors.As(err, &limit) {
				t.Errorf("%s: want a LimitError, got %T", c.name, err)
			}
			if c.err == "path" && !errors.As(err, &inv) {
				t.Errorf("%s: want an InvalidError, got %T", c.name, err)
			}
			continue
		}
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		c.want.Uses = sortedStrings(c.want.Uses)
		got.Uses = sortedStrings(got.Uses)
		if got.Kind != c.want.Kind || got.Entry != c.want.Entry || got.Tier != c.want.Tier || got.Files != c.want.Files ||
			got.Bytes != c.want.Bytes || strings.Join(got.Uses, ",") != strings.Join(c.want.Uses, ",") ||
			strings.Join(caps(got.Capabilities), ",") != strings.Join(caps(c.want.Capabilities), ",") {
			t.Errorf("%s: got %+v, want %+v", c.name, got, c.want)
		}
	}
	// The elements major must exist when a library is set.
	fsys := fstest.MapFS{
		"index.html": &fstest.MapFile{Data: []byte("<p>ok</p>")},
		"trebi.json": &fstest.MapFile{Data: []byte(`{"type":"app","entry":"index.html","elements":"9"}`)},
	}
	_, err = Check(context.Background(), fsys, CheckOptions{Elements: lib})
	var inv *InvalidError
	if !errors.As(err, &inv) || inv.Fields[0].Field != "manifest.elements" {
		t.Fatalf("elements major: %v", err)
	}
}

// TestCheckWarnsScriptBoardNotInteractive gives one warning for each board that
// runs a script and does not say that it is interactive.
func TestCheckWarnsScriptBoardNotInteractive(t *testing.T) {
	t.Parallel()
	const warn = `: the board has a script and no is_interactive. Set "is_interactive": true when its controls work.`
	const script = `<!doctype html><body><p>A</p><script>alert(1)</script></body>`
	board := func(flag string) string {
		return `{"x":0,"y":0,"w":100,"h":100` + flag + `}`
	}
	cases := []struct {
		name     string
		boards   string
		files    map[string]string
		warnings []string
	}{
		{
			name:     "inline script with no flag",
			boards:   `{"a.html":` + board("") + `}`,
			files:    map[string]string{"a.html": script},
			warnings: []string{"a.html" + warn},
		},
		{
			name:   "inline script with the flag",
			boards: `{"a.html":` + board(`,"is_interactive":true`) + `}`,
			files:  map[string]string{"a.html": script},
		},
		{
			name:   "library script only",
			boards: `{"a.html":` + board("") + `}`,
			files: map[string]string{
				"a.html": `<!doctype html><head><script type="module" src="/_t/elements@1/board.js"></script></head><body><p>A</p></body>`,
			},
		},
		{
			name:   "data block only",
			boards: `{"a.html":` + board("") + `}`,
			files: map[string]string{
				"a.html": `<!doctype html><body><script type="application/json">{"a":1}</script></body>`,
			},
		},
		{
			name:   "Design board",
			boards: `{"a.dc.html":` + board("") + `}`,
			files:  map[string]string{"a.dc.html": script},
		},
		{
			name:     "its own script file",
			boards:   `{"a.html":` + board("") + `}`,
			files:    map[string]string{"a.html": `<!doctype html><body><script src="app.js"></script></body>`, "app.js": "alert(1)"},
			warnings: []string{"a.html" + warn},
		},
		{
			name:     "two boards in path order",
			boards:   `{"b.html":` + board("") + `,"a.html":` + board("") + `}`,
			files:    map[string]string{"a.html": script, "b.html": script},
			warnings: []string{"a.html" + warn, "b.html" + warn},
		},
	}
	for _, c := range cases {
		files := map[string]string{"trebi.json": `{"type":"canvas"}`, "canvas.json": `{"boards":` + c.boards + `}`}
		maps.Copy(files, c.files)
		fsys := fstest.MapFS{}
		for p, body := range files {
			fsys[p] = &fstest.MapFile{Data: []byte(body)}
		}
		got, err := Check(context.Background(), fsys, CheckOptions{})
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		// The warning of a canvas with no data-oid has its own test.
		got.Warnings = slices.DeleteFunc(got.Warnings, func(w string) bool {
			return strings.HasSuffix(w, "a comment cannot follow an element to the next version")
		})
		if strings.Join(got.Warnings, "\n") != strings.Join(c.warnings, "\n") {
			t.Errorf("%s: warnings %q, want %q", c.name, got.Warnings, c.warnings)
		}
	}
}

// TestCheckWarnsNoDataOID gives one warning to a canvas with no data-oid on
// its boards. A canvas with one, a Design canvas, and a page get none.
func TestCheckWarnsNoDataOID(t *testing.T) {
	t.Parallel()
	const warn = "canvas.boards: no element has data-oid; a comment cannot follow an element to the next version"
	board := `{"x":0,"y":0,"w":100,"h":100}`
	cases := []struct {
		name  string
		files map[string]string
		warn  bool
	}{
		{"a canvas with no data-oid", map[string]string{"trebi.json": `{"type":"canvas"}`, "canvas.json": `{"boards":{"a.html":` + board + `}}`, "a.html": `<button>Go</button>`}, true},
		{"a canvas with one", map[string]string{"trebi.json": `{"type":"canvas"}`, "canvas.json": `{"boards":{"a.html":` + board + `}}`, "a.html": `<button data-oid="cta">Go</button>`}, false},
		{"a Design canvas", map[string]string{"trebi.json": `{"type":"canvas"}`, "canvas.json": `{"boards":{"a.dc.html":` + board + `}}`, "a.dc.html": `<button>Go</button>`}, false},
		{"a page", map[string]string{"index.html": `<button>Go</button>`}, false},
	}
	for _, c := range cases {
		fsys := fstest.MapFS{}
		for p, body := range c.files {
			fsys[p] = &fstest.MapFile{Data: []byte(body)}
		}
		got, err := Check(context.Background(), fsys, CheckOptions{})
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		if has := slices.Contains(got.Warnings, warn); has != c.warn {
			t.Errorf("%s: warnings %q, want the warning %v", c.name, got.Warnings, c.warn)
		}
	}
}

// TestCheckWarnsDuplicateDataOID gives one warning for each data-oid that is
// on two elements of one board, however many elements have it. Two boards
// can have the same data-oid.
func TestCheckWarnsDuplicateDataOID(t *testing.T) {
	t.Parallel()
	fsys := fstest.MapFS{}
	for p, body := range map[string]string{
		"trebi.json":  `{"type":"canvas"}`,
		"canvas.json": `{"boards":{"a.html":{"x":0,"y":0,"w":100,"h":100},"b.html":{"x":0,"y":0,"w":100,"h":100}}}`,
		"a.html":      `<button data-oid="cta">One</button><a data-oid="cta">Two</a><p data-oid="x"></p><p data-oid="x"></p><p data-oid="y"></p><p data-oid="y"></p><p data-oid="y"></p>`,
		"b.html":      `<button data-oid="cta">Three</button>`,
	} {
		fsys[p] = &fstest.MapFile{Data: []byte(body)}
	}
	got, err := Check(context.Background(), fsys, CheckOptions{})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		`a.html: data-oid "cta" is on two elements; give each element its own`,
		`a.html: data-oid "x" is on two elements; give each element its own`,
		`a.html: data-oid "y" is on two elements; give each element its own`,
	}
	if strings.Join(got.Warnings, "\n") != strings.Join(want, "\n") {
		t.Errorf("warnings %q, want %q", got.Warnings, want)
	}
}

// TestScriptsOf gives the script parts of one file.
func TestScriptsOf(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		file string
		body string
		srcs []string
		code []string
	}{
		{
			name: "html with mixed scripts",
			file: "index.html",
			body: `<script type="module" src="/_t/elements@1/trebi.js"></script>` +
				`<script>window.claude.use("x")</script>` +
				`<script type="text/plain">claude.use(1)</script>` +
				`<button onclick="claude.use('x')">Go</button>`,
			srcs: []string{"/_t/elements@1/trebi.js"},
			code: []string{`window.claude.use("x")`, `claude.use('x')`},
		},
		{
			name: "typescript import",
			file: "app.ts",
			body: `import "/_t/elements@1/index.js";`,
			srcs: []string{"/_t/elements@1/index.js"},
			code: []string{`import "/_t/elements@1/index.js";`},
		},
		{
			name: "css is not code",
			file: "a.css",
			body: "/* claude.use( */",
		},
		{
			name: "broken html tail",
			file: "index.html",
			body: `<script>window.claude`,
			code: []string{"window.claude"},
		},
	}
	for _, c := range cases {
		sp := scriptsOf(c.file, []byte(c.body))
		if strings.Join(sp.Srcs, "|") != strings.Join(c.srcs, "|") {
			t.Errorf("%s: srcs = %q, want %q", c.name, sp.Srcs, c.srcs)
		}
		var code []string
		for _, b := range sp.Code {
			code = append(code, string(b))
		}
		if strings.Join(code, "|") != strings.Join(c.code, "|") {
			t.Errorf("%s: code = %q, want %q", c.name, code, c.code)
		}
	}
}

func sortedStrings(s []string) []string {
	out := append([]string(nil), s...)
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && out[j] < out[j-1]; j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

func caps(c []Capability) []string {
	out := make([]string, len(c))
	for i, v := range c {
		out[i] = string(v)
	}
	return out
}

// TestCheckContract runs Check on each bundle fixture of the contract and
// compares the result with the report that the fixture states.
func TestCheckContract(t *testing.T) {
	t.Parallel()
	fsys := contract.FS()
	entries, err := fs.ReadDir(fsys, "check")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		name := e.Name()
		t.Run(name, func(t *testing.T) {
			wantRaw, err := fs.ReadFile(fsys, "check/"+name+"/want.json")
			if err != nil {
				t.Fatal(err)
			}
			var want Report
			if err := json.Unmarshal(wantRaw, &want); err != nil {
				t.Fatal(err)
			}
			bundle, err := fs.Sub(fsys, "check/"+name+"/bundle")
			if err != nil {
				t.Fatal(err)
			}
			got, err := Check(context.Background(), bundle, CheckOptions{})
			if err != nil {
				t.Fatal(err)
			}
			want.Uses = sortedStrings(want.Uses)
			got.Uses = sortedStrings(got.Uses)
			want.Warnings = sortedStrings(want.Warnings)
			got.Warnings = sortedStrings(got.Warnings)
			if got.Kind != want.Kind || got.Entry != want.Entry || got.Tier != want.Tier || got.Files != want.Files ||
				got.Bytes != want.Bytes || got.Design != want.Design || strings.Join(got.Uses, ",") != strings.Join(want.Uses, ",") ||
				strings.Join(got.Warnings, "\n") != strings.Join(want.Warnings, "\n") {
				t.Fatalf("got %+v, want %+v", got, want)
			}
		})
	}
}

// TestSkip reports the files that stay out of a bundle.
func TestSkip(t *testing.T) {
	t.Parallel()
	for p, want := range map[string]bool{
		".git/config":         true,
		"a/node_modules/x":    true,
		".trebi/x":            true,
		"a/.trebi-write-1":    true,
		".venv/x":             true,
		"a/__pycache__/b.pyc": true,
		"x.pyc":               true,
		".ruff_cache/y":       true,
		".ty/z":               true,
		".ty_cache/z":         true,
		"a/.mypy_cache/b/c":   true,
		"index.html":          false,
		"assets/logo.svg":     false,
		"src/app.py":          false,
		"src/_cache.py":       false,
		"src/cache.py":        false,
	} {
		if got := Skip(p); got != want {
			t.Errorf("Skip(%q) = %v", p, got)
		}
	}
}

// TestCheckNoFiles gives the error of an empty bundle.
func TestCheckNoFiles(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	_, err := Check(context.Background(), os.DirFS(dir), CheckOptions{})
	var inv *InvalidError
	if !errors.As(err, &inv) || inv.Fields[0].Field != "files" {
		t.Fatalf("empty: %v", err)
	}
}

// TestCheckBundleDir checks a folder on disk with a subfolder.
func TestCheckBundleDir(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<p>ok</p>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "assets", "logo.svg"), []byte("<svg/>"), 0o644); err != nil {
		t.Fatal(err)
	}
	rep, err := Check(context.Background(), os.DirFS(dir), CheckOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if rep.Files != 2 || rep.Entry != "index.html" || rep.Tier != TierA {
		t.Fatalf("report %+v", rep)
	}
}

func TestCheckAppViewsNoEntry(t *testing.T) {
	t.Parallel()
	fsys := fstest.MapFS{ManifestPath: {Data: []byte(`{"schema":"trebi-app/1","kind":"app","title":"Notes","views":[{"name":"All","type":"list","record":"note"}]}`)}}
	rep, err := Check(context.Background(), fsys, CheckOptions{})
	if err != nil || rep.Entry != "" || rep.Kind != KindApp || rep.Tier != TierC {
		t.Fatalf("report %+v, %v", rep, err)
	}
	var need *NeedsHostError
	if _, err := BuildPortable(context.Background(), fsys, PortableOptions{Out: t.TempDir()}); !errors.As(err, &need) {
		t.Errorf("portable: %v, want NeedsHostError", err)
	}
}
