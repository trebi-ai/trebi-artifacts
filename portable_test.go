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
	fsys := fstest.MapFS{}
	for p, body := range files {
		fsys[p] = &fstest.MapFile{Data: []byte(body)}
	}
	out := filepath.Join(t.TempDir(), "out")
	p, err := BuildPortable(t.Context(), fsys, PortableOptions{Out: out, Data: data})
	var wrote []string
	_ = fs.WalkDir(os.DirFS(out), ".", func(p string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			wrote = append(wrote, p)
		}
		return nil
	})
	slices.Sort(wrote)
	if err == nil && strings.Join(wrote, ",") != strings.Join(p.Files, ",") {
		t.Fatalf("files in out = %v, Portable.Files = %v", wrote, p.Files)
	}
	return p, out, err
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
		_, _, err := buildPortable(t, map[string]string{
			"trebi.json":  `{"type":"canvas"}`,
			"canvas.json": `{"boards":{"b.html":{"x":0,"y":0,"w":100,"h":100}},"order":["b.html"]}`,
			"b.html":      "<html><body>board</body></html>",
		}, nil)
		var unsupported *UnsupportedError
		if !errors.As(err, &unsupported) || unsupported.Kind != KindCanvas {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("react page", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{"App.jsx": "export default function App() { return <p>x</p>; }\n"}, nil)
		var unsupported *UnsupportedError
		if !errors.As(err, &unsupported) || unsupported.Kind != KindApp {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("runtime page", func(t *testing.T) {
		t.Parallel()
		_, _, err := buildPortable(t, map[string]string{"index.html": `<html><head><script type="module" src="/_t/elements@1/index.js"></script></head><body></body></html>`}, nil)
		// Check classes a page that loads the runtime as Tier C: it needs the host.
		var need *NeedsHostError
		if !errors.As(err, &need) || strings.Join(need.Uses, ",") != "trebi.use" {
			t.Fatalf("err = %v", err)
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
