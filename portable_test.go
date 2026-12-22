package artifacts

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
)

// buildPortable builds files into a fresh folder and lists what it wrote.
func buildPortable(t *testing.T, files map[string]string, data []byte) (Portable, string, error) {
	t.Helper()
	return buildPortableOpts(t, files, PortableOptions{Data: data})
}

// buildPortableOpts builds files with options and lists what it wrote.
func buildPortableOpts(t *testing.T, files map[string]string, o PortableOptions) (Portable, string, error) {
	t.Helper()
	fsys := fstest.MapFS{}
	for p, body := range files {
		fsys[p] = &fstest.MapFile{Data: []byte(body)}
	}
	o.Out = filepath.Join(t.TempDir(), "out")
	p, err := BuildPortable(t.Context(), fsys, o)
	var wrote []string
	_ = fs.WalkDir(os.DirFS(o.Out), ".", func(p string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			wrote = append(wrote, p)
		}
		return nil
	})
	slices.Sort(wrote)
	if err == nil && strings.Join(wrote, ",") != strings.Join(p.Files, ",") {
		t.Fatalf("files in out = %v, Portable.Files = %v", wrote, p.Files)
	}
	return p, o.Out, err
}

func readOut(t *testing.T, out, p string) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(out, p))
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestBuildPortable(t *testing.T) {
	t.Parallel()
	t.Run("plain page", func(t *testing.T) {
		t.Parallel()
		p, out, err := buildPortable(t, map[string]string{
			"trebi.json":  `{"type":"app","entry":"report.html"}`,
			"report.html": "<!doctype html><html><body><p>done</p></body></html>",
			"style.css":   "p{}",
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if p.Static || p.Report.Tier != TierA {
			t.Fatalf("portable = %+v", p)
		}
		if files := strings.Join(p.Files, ","); files != "index.html,report.html,style.css" {
			t.Fatalf("files = %s", files)
		}
		if body := readOut(t, out, "index.html"); !strings.Contains(body, "<p>done</p>") {
			t.Fatalf("index.html = %q", body)
		}
	})
	t.Run("plain page at the root", func(t *testing.T) {
		t.Parallel()
		p, _, err := buildPortable(t, map[string]string{"index.html": "<html><body>root</body></html>"}, nil)
		if err != nil || strings.Join(p.Files, ",") != "index.html" {
			t.Fatalf("files %v err %v", p.Files, err)
		}
	})
	t.Run("a file that is not a page", func(t *testing.T) {
		t.Parallel()
		_, out, err := buildPortable(t, map[string]string{"data.csv": "a,b\n1,2\n"}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if body := readOut(t, out, "index.html"); !strings.Contains(body, `href="data.csv"`) {
			t.Fatalf("index.html = %q", body)
		}
	})
	t.Run("doc", func(t *testing.T) {
		t.Parallel()
		p, out, err := buildPortable(t, map[string]string{"trebi.json": `{"type":"doc"}`, "doc.md": "# Title\n\nHello **there**\n"}, nil)
		if err != nil {
			t.Fatal(err)
		}
		body := readOut(t, out, "index.html")
		if !p.Static || strings.Join(p.Files, ",") != "index.html" || !strings.Contains(body, "<strong>there</strong>") || strings.Contains(body, "<script") {
			t.Fatalf("portable = %+v, index.html = %q", p, body)
		}
	})
	t.Run("tier c", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{
			"trebi.json": `{"entry":"index.html","capabilities":{"db":{}}}`,
			"index.html": "<html><body>app</body></html>",
		}, nil)
		var need *NeedsHostError
		if !errors.As(err, &need) || strings.Join(need.Uses, ",") != "trebi.use" {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("canvas", func(t *testing.T) {
		t.Parallel()
		p, out, err := buildPortable(t, map[string]string{
			"trebi.json":  `{"type":"canvas"}`,
			"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
			"b.html":      "<html><body>board</body></html>",
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if p.Static || p.Report.Tier != TierB || strings.Join(p.Runtime, ",") != "elements@1" {
			t.Fatalf("portable = %+v", p)
		}
		for _, f := range []string{"index.html", "canvas.json", "b.html", "t/elements@1/canvas.js", "t/elements@1/trebi.js", "t/elements@1/board.js"} {
			if !slices.Contains(p.Files, f) {
				t.Fatalf("files %v lack %s", p.Files, f)
			}
		}
		// The name of the protocol chunk holds the hash of its build.
		if !slices.ContainsFunc(p.Files, func(f string) bool {
			return strings.HasPrefix(f, "t/elements@1/chunks/protocol-")
		}) {
			t.Fatalf("files %v lack the protocol chunk", p.Files)
		}
		if body := readOut(t, out, "index.html"); !strings.Contains(body, `src="./t/elements@1/trebi.js"`) || !strings.Contains(body, `src="./t/elements@1/canvas.js"`) {
			t.Fatalf("index.html = %q", body)
		}
		if body := readOut(t, out, "b.html"); !strings.Contains(body, `src="./t/elements@1/board.js"`) {
			t.Fatalf("b.html = %q", body)
		}
		for _, f := range []string{"t/elements@1/doc.html", "t/elements@1/index.js", "t/elements@1/chunks/registry-BWO-glrF.js"} {
			if slices.Contains(p.Files, f) {
				t.Fatalf("files hold the unused %s", f)
			}
		}
	})
	t.Run("canvas board in a folder", func(t *testing.T) {
		t.Parallel()
		_, out, err := buildPortable(t, map[string]string{
			"trebi.json":  `{"type":"canvas"}`,
			"canvas.json": `{"boards":{"sub/b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["sub/b.html"]}`,
			"sub/b.html":  "<html><body>board</body></html>",
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if body := readOut(t, out, "sub/b.html"); !strings.Contains(body, `src="../t/elements@1/board.js"`) {
			t.Fatalf("sub/b.html = %q", body)
		}
	})
	t.Run("react page", func(t *testing.T) {
		t.Parallel()
		p, out, err := buildPortable(t, map[string]string{"App.jsx": "import { useState } from \"react\";\nexport default function App() { const [n, setN] = useState(0); return <button onClick={() => setN(n + 1)}>count {n}</button>; }\n"}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if p.Static || p.Report.Tier != TierB || strings.Join(p.Runtime, ",") != "elements@1,react@1" {
			t.Fatalf("portable = %+v", p)
		}
		for _, f := range []string{"index.html", "t/build/app.js", "t/react@1/boot.js", "t/react@1/theme.css", "t/react@1/tailwind.js", "t/react@1/react.js", "t/react@1/jsx-runtime.js", "t/elements@1/trebi.js"} {
			if !slices.Contains(p.Files, f) {
				t.Fatalf("files %v lack %s", p.Files, f)
			}
		}
		for _, f := range []string{"t/react@1/importmap.json", "t/react@1/mathjs.js", "t/elements@1/index.js"} {
			if slices.Contains(p.Files, f) {
				t.Fatalf("files hold the unused %s", f)
			}
		}
		body := readOut(t, out, "index.html")
		for _, want := range []string{`from "./t/react@1/boot.js"`, `from "./t/build/app.js"`, `"./t/react@1/react.js"`, `"./t/elements@1/trebi.js"`} {
			if !strings.Contains(body, want) {
				t.Fatalf("index.html lacks %s: %q", want, body)
			}
		}
	})
	t.Run("react page with an index.html", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{
			"trebi.json": `{"entry":"App.jsx"}`,
			"App.jsx":    "export default function App() { return <p>x</p>; }\n",
			"index.html": "<html><body>old</body></html>",
		}, nil)
		var invalid *InvalidError
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "files.index.html" {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("runtime page", func(t *testing.T) {
		t.Parallel()
		p, out, err := buildPortable(t, map[string]string{"index.html": `<html><head><script type="module" src="/_t/elements@1/index.js"></script></head><body></body></html>`}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if p.Static || strings.Join(p.Runtime, ",") != "elements@1" {
			t.Fatalf("portable = %+v", p)
		}
		if body := readOut(t, out, "index.html"); !strings.Contains(body, `src="./t/elements@1/index.js"`) {
			t.Fatalf("index.html = %q", body)
		}
	})
	t.Run("runtime page in a folder", func(t *testing.T) {
		t.Parallel()
		_, out, err := buildPortable(t, map[string]string{
			"sub/page.html": `<html><head><script type="module" src="/_t/elements@1/index.js"></script></head><body></body></html>`,
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		if body := readOut(t, out, "index.html"); !strings.Contains(body, `src="./t/elements@1/index.js"`) {
			t.Fatalf("index.html = %q", body)
		}
		if body := readOut(t, out, "sub/page.html"); !strings.Contains(body, `src="../t/elements@1/index.js"`) {
			t.Fatalf("sub/page.html = %q", body)
		}
	})
	t.Run("runtime page with an unknown build", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{"index.html": `<html><head><script type="module" src="/_t/nope@1/x.js"></script></head><body></body></html>`}, nil)
		var need *NeedsHostError
		if !errors.As(err, &need) {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("runtime page with a path that is not a build", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{"index.html": `<html><head><script type="module" src="/_t/x.js"></script></head><body></body></html>`}, nil)
		var need *NeedsHostError
		if !errors.As(err, &need) {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("claude use", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{"index.html": `<html><body><script>window.claude.use()</script></body></html>`}, nil)
		var need *NeedsHostError
		if !errors.As(err, &need) || strings.Join(need.Uses, ",") != "claude.use" {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("runtime folder in the bundle", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{
			"t/keep.txt": "x",
			"index.html": `<html><head><script type="module" src="/_t/elements@1/index.js"></script></head><body></body></html>`,
		}, nil)
		var invalid *InvalidError
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "files.t/keep.txt" {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("assets stay out", func(t *testing.T) {
		t.Parallel()
		p, _, err := buildPortableOpts(t, map[string]string{
			"index.html": `<html><head><script type="module" src="/_t/elements@1/index.js"></script></head><body></body></html>`,
		}, PortableOptions{})
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(strings.Join(p.Report.Warnings, "\n"), "asset files of elements@1") {
			t.Fatalf("warnings = %v", p.Report.Warnings)
		}
		for _, f := range p.Files {
			if strings.HasPrefix(f, "t/elements@1/assets/") {
				t.Fatalf("files hold %s", f)
			}
		}
	})
	t.Run("assets come with the flag", func(t *testing.T) {
		t.Parallel()
		p, _, err := buildPortableOpts(t, map[string]string{
			"index.html": `<html><head><script type="module" src="/_t/elements@1/index.js"></script></head><body></body></html>`,
		}, PortableOptions{Assets: true})
		if err != nil {
			t.Fatal(err)
		}
		var assets int
		for _, f := range p.Files {
			if strings.HasPrefix(f, "t/elements@1/assets/") {
				assets++
			}
		}
		if assets == 0 {
			t.Fatalf("files hold no asset: %v", p.Files)
		}
	})
	t.Run("out not empty", func(t *testing.T) {
		t.Parallel()
		out := t.TempDir()
		if err := os.WriteFile(filepath.Join(out, "old.txt"), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
		fsys := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<html></html>")}}
		_, err := BuildPortable(t.Context(), fsys, PortableOptions{Out: out})
		var invalid *InvalidError
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "out" {
			t.Fatalf("err = %v", err)
		}
	})
}

func TestBuildPortableReport(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"trebi.json":        `{"type":"doc","entry":"report.md","report":{}}`,
		"report.md":         "# Cars\n",
		"report.md.tmpl":    carTemplate,
		"report.schema":     "",
		"schema.json":       carSchema,
		"data.json":         carData,
		"reportlib.md.tmpl": "",
	}
	delete(files, "report.schema")
	delete(files, "reportlib.md.tmpl")
	t.Run("data file", func(t *testing.T) {
		t.Parallel()
		p, out, err := buildPortable(t, files, nil)
		if err != nil {
			t.Fatal(err)
		}
		if body := readOut(t, out, "index.html"); !p.Static || !strings.Contains(body, "Curitiba") || !strings.Contains(body, "Civic") {
			t.Fatalf("index.html = %q", body)
		}
	})
	t.Run("data flag", func(t *testing.T) {
		t.Parallel()
		_, out, err := buildPortable(t, files, []byte(`{"city":"Lisboa","cars":[]}`))
		if err != nil {
			t.Fatal(err)
		}
		if body := readOut(t, out, "index.html"); !strings.Contains(body, "Lisboa") || strings.Contains(body, "Curitiba") {
			t.Fatalf("index.html = %q", body)
		}
	})
	t.Run("no data", func(t *testing.T) {
		t.Parallel()
		none := map[string]string{}
		for k, v := range files {
			if k != "data.json" {
				none[k] = v
			}
		}
		p, out, err := buildPortable(t, none, nil)
		if err != nil {
			t.Fatal(err)
		}
		if body := readOut(t, out, "index.html"); !p.Static || !strings.Contains(body, "no data yet") {
			t.Fatalf("index.html = %q", body)
		}
	})
}

// TestBuildPortableReportFromDir builds a report from a real folder. os.DirFS refuses an
// empty path with ErrInvalid, so a report with no example must not read one.
func TestBuildPortableReportFromDir(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	for p, body := range map[string]string{
		"trebi.json":     `{"type":"doc","entry":"report.md","report":{}}`,
		"report.md":      "# Cars\n",
		"report.md.tmpl": "# Cars in {{.city}}\n",
		"schema.json":    carSchema,
		"data.json":      carData,
	} {
		if err := os.WriteFile(filepath.Join(dir, p), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	out := filepath.Join(t.TempDir(), "out")
	p, err := BuildPortable(t.Context(), os.DirFS(dir), PortableOptions{Out: out})
	if err != nil || !p.Static || strings.Join(p.Files, ",") != "index.html" {
		t.Fatalf("portable = %+v, err = %v", p, err)
	}
	if body := readOut(t, out, "index.html"); !strings.Contains(body, "Curitiba") {
		t.Fatalf("index.html = %q", body)
	}
}
