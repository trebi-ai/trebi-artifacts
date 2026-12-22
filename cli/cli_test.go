package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"

	"github.com/trebi-ai/trebi-artifacts"
	"github.com/trebi-ai/trebi-artifacts/elements"
)

// run runs the root command with args and gives the exit code, the output,
// and the error output.
func run(t *testing.T, o Options, args ...string) (int, string, string) {
	t.Helper()
	if o.Elements == nil {
		lib, err := elements.New(elements.FS())
		if err != nil {
			t.Fatal(err)
		}
		o.Elements = lib
	}
	var out, errOut bytes.Buffer
	o.Stdout, o.Stderr = &out, &errOut
	err := Command(o).Run(t.Context(), append([]string{"trebi-artifacts"}, args...))
	if err == nil {
		return 0, out.String(), errOut.String()
	}
	var code cli.ExitCoder
	if !errors.As(err, &code) {
		t.Fatalf("a plain error: %v", err)
	}
	return code.ExitCode(), out.String(), errOut.String()
}

// write makes a folder with files.
func write(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for p, body := range files {
		full := filepath.Join(dir, p)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestCommandCheck(t *testing.T) {
	t.Parallel()
	t.Run("bad folder", func(t *testing.T) {
		t.Parallel()
		dir := write(t, map[string]string{"a.html": "<html></html>", "b.html": "<html></html>"})
		code, out, errOut := run(t, Options{}, "check", dir)
		if code != 1 || out != "" || !strings.Contains(errOut, "files: a bundle of several files needs index.html") {
			t.Fatalf("code %d out %q err %q", code, out, errOut)
		}
	})
	t.Run("json", func(t *testing.T) {
		t.Parallel()
		dir := write(t, map[string]string{"index.html": "<html><body>ok</body></html>"})
		code, out, errOut := run(t, Options{}, "check", dir, "--json")
		var rep struct {
			Tier  string `json:"tier"`
			Entry string `json:"entry"`
		}
		if err := json.Unmarshal([]byte(out), &rep); err != nil {
			t.Fatalf("out %q: %v", out, err)
		}
		if code != 0 || errOut != "" || rep.Tier != "A" || rep.Entry != "index.html" {
			t.Fatalf("code %d rep %+v err %q", code, rep, errOut)
		}
	})
	t.Run("text", func(t *testing.T) {
		t.Parallel()
		dir := write(t, map[string]string{"index.html": "<html></html>"})
		code, out, _ := run(t, Options{}, "check", dir)
		if code != 0 || !strings.HasPrefix(out, "tier A  kind html  entry index.html") {
			t.Fatalf("code %d out %q", code, out)
		}
	})
	t.Run("two folders", func(t *testing.T) {
		t.Parallel()
		code, _, errOut := run(t, Options{}, "check", "a", "b")
		if code != 2 || !strings.Contains(errOut, "usage: trebi-artifacts check <dir>") {
			t.Fatalf("code %d err %q", code, errOut)
		}
	})
}

func TestCommandBuild(t *testing.T) {
	t.Parallel()
	t.Run("portable", func(t *testing.T) {
		t.Parallel()
		dir := write(t, map[string]string{"page.html": "<html><body><p>hi</p></body></html>"})
		out := filepath.Join(t.TempDir(), "out")
		code, stdout, errOut := run(t, Options{}, "build", dir, "--portable", "-o", out)
		if code != 0 || errOut != "" {
			t.Fatalf("code %d err %q", code, errOut)
		}
		if !strings.Contains(stdout, filepath.Join(out, "index.html")) || !strings.Contains(stdout, filepath.Join(out, "page.html")) {
			t.Fatalf("out %q", stdout)
		}
		if _, err := os.Stat(filepath.Join(out, "index.html")); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("json", func(t *testing.T) {
		t.Parallel()
		dir := write(t, map[string]string{"index.html": "<html></html>"})
		out := filepath.Join(t.TempDir(), "out")
		code, stdout, _ := run(t, Options{}, "build", dir, "--portable", "-o", out, "--json")
		var p struct {
			Files  []string `json:"files"`
			Static bool     `json:"static"`
		}
		if err := json.Unmarshal([]byte(stdout), &p); err != nil || code != 0 || len(p.Files) != 1 || p.Static {
			t.Fatalf("code %d out %q err %v", code, stdout, err)
		}
	})
	t.Run("no portable", func(t *testing.T) {
		t.Parallel()
		code, _, errOut := run(t, Options{}, "build", ".", "-o", t.TempDir())
		if code != 2 || !strings.Contains(errOut, "build needs --portable") || !strings.Contains(errOut, "usage: trebi-artifacts build <dir> --portable -o <out>") {
			t.Fatalf("code %d err %q", code, errOut)
		}
	})
	t.Run("no out", func(t *testing.T) {
		t.Parallel()
		code, _, errOut := run(t, Options{}, "build", ".", "--portable")
		if code != 2 || !strings.Contains(errOut, "build needs -o <out>") {
			t.Fatalf("code %d err %q", code, errOut)
		}
	})
	t.Run("needs a host", func(t *testing.T) {
		t.Parallel()
		dir := write(t, map[string]string{
			"trebi.json": `{"entry":"index.html","capabilities":{"db":{}}}`,
			"index.html": "<html></html>",
		})
		code, _, errOut := run(t, Options{}, "build", dir, "--portable", "-o", filepath.Join(t.TempDir(), "out"))
		if code != 1 || !strings.Contains(errOut, "the bundle needs a host: trebi.use") {
			t.Fatalf("code %d err %q", code, errOut)
		}
	})
}

func TestCommandsMount(t *testing.T) {
	t.Parallel()
	cmds := Commands(Options{})
	var names []string
	for _, c := range cmds {
		names = append(names, c.Name)
	}
	if strings.Join(names, ",") != "check,build,export,render,serve,inspect" {
		t.Fatalf("commands %v", names)
	}
}
func TestCommandExport(t *testing.T) {
	dir := write(t, map[string]string{"doc.md": "# Plan\n"})
	t.Run("md", func(t *testing.T) {
		out := filepath.Join(t.TempDir(), "plan.md")
		code, stdout, errOut := run(t, Options{}, "export", dir, "--format", "md", "-o", out)
		if code != 0 || errOut != "" || !strings.Contains(stdout, "wrote "+out) {
			t.Fatalf("code %d out %q err %q", code, stdout, errOut)
		}
		if b, err := os.ReadFile(out); err != nil || string(b) != "# Plan\n" {
			t.Fatalf("file %q %v", b, err)
		}
	})
	t.Run("html", func(t *testing.T) {
		out := filepath.Join(t.TempDir(), "plan.html")
		code, _, errOut := run(t, Options{}, "export", dir, "--format", "html", "-o", out)
		if code != 0 || errOut != "" {
			t.Fatalf("code %d err %q", code, errOut)
		}
		if b, err := os.ReadFile(out); err != nil || !bytes.HasPrefix(b, []byte("<!doctype html>")) {
			t.Fatalf("file %q %v", b, err)
		}
	})
	t.Run("docx", func(t *testing.T) {
		out := filepath.Join(t.TempDir(), "plan.docx")
		code, _, errOut := run(t, Options{}, "export", dir, "--format", "docx", "-o", out)
		if code != 0 || errOut != "" {
			t.Fatalf("code %d err %q", code, errOut)
		}
		if b, err := os.ReadFile(out); err != nil || !bytes.HasPrefix(b, []byte("PK")) {
			t.Fatalf("file %q %v", b, err)
		}
	})
	t.Run("unknown format", func(t *testing.T) {
		code, _, errOut := run(t, Options{}, "export", dir, "--format", "rtf", "-o", "plan.rtf")
		if code != 1 || !strings.Contains(errOut, "unknown format") {
			t.Fatalf("code %d err %q", code, errOut)
		}
	})
}

func TestCommandRender(t *testing.T) {
	dir := write(t, map[string]string{
		"trebi.json":     `{"type":"doc","entry":"report.md","report":{"subject":"Cars in {{.city}}"}}`,
		"report.md":      "# Cars\n",
		"report.md.tmpl": "# Cars in {{.city}}\n",
		"schema.json":    `{"type":"object","properties":{"city":{"type":"string"}}}`,
	})
	t.Run("data", func(t *testing.T) {
		data := filepath.Join(t.TempDir(), "cars.json")
		if err := os.WriteFile(data, []byte(`{"city":"Sé"}`), 0o644); err != nil {
			t.Fatal(err)
		}
		code, out, errOut := run(t, Options{}, "render", dir, "--data", data)
		if code != 0 || errOut != "" {
			t.Fatalf("code %d out %q err %q", code, out, errOut)
		}
		if !strings.Contains(out, "subject: Cars in Sé\n") || !strings.Contains(out, "# Cars in Sé") {
			t.Fatalf("out %q", out)
		}
	})
	t.Run("no data", func(t *testing.T) {
		code, out, errOut := run(t, Options{}, "render", dir)
		if code != 0 || errOut != "" || out != "This report has no data yet.\n" {
			t.Fatalf("code %d out %q err %q", code, out, errOut)
		}
	})
	t.Run("out file", func(t *testing.T) {
		file := filepath.Join(t.TempDir(), "cars.md")
		code, out, errOut := run(t, Options{}, "render", dir, "-o", file)
		if code != 0 || errOut != "" || !strings.Contains(out, "wrote "+file) {
			t.Fatalf("code %d out %q err %q", code, out, errOut)
		}
		if b, err := os.ReadFile(file); err != nil || string(b) != "This report has no data yet.\n" {
			t.Fatalf("file %q %v", b, err)
		}
	})
}

// fakeRenderer records the URLs of the renders and gives a fixed body.
type fakeRenderer struct {
	pdfs []string
	pngs []string
}

func (f *fakeRenderer) PDF(_ context.Context, url string, _ artifacts.PrintOptions) ([]byte, error) {
	f.pdfs = append(f.pdfs, url)
	return []byte("%PDF-fake"), nil
}

func (f *fakeRenderer) PNG(_ context.Context, url string, _ artifacts.ShotOptions) ([]byte, error) {
	f.pngs = append(f.pngs, url)
	return []byte("PNG-fake"), nil
}

func TestCommandExportPage(t *testing.T) {
	t.Parallel()
	dir := write(t, map[string]string{"index.html": "<!doctype html><p>hi</p>"})
	r := &fakeRenderer{}
	out := filepath.Join(t.TempDir(), "page.pdf")
	code, stdout, errOut := run(t, Options{Renderer: r}, "export", dir, "--format", "pdf", "-o", out)
	if code != 0 || errOut != "" || !strings.Contains(stdout, "wrote "+out) {
		t.Fatalf("code %d out %q err %q", code, stdout, errOut)
	}
	if b, err := os.ReadFile(out); err != nil || string(b) != "%PDF-fake" {
		t.Fatalf("file %q %v", b, err)
	}
	if len(r.pdfs) != 1 || !strings.Contains(r.pdfs[0], "/a/") {
		t.Fatalf("pdfs = %v", r.pdfs)
	}
	// A png goes through the same host.
	r = &fakeRenderer{}
	out = filepath.Join(t.TempDir(), "page.png")
	code, _, errOut = run(t, Options{Renderer: r}, "export", dir, "--format", "png", "-o", out)
	if code != 0 || errOut != "" || len(r.pngs) != 1 {
		t.Fatalf("png: code %d err %q pngs %v", code, errOut, r.pngs)
	}
	if b, err := os.ReadFile(out); err != nil || string(b) != "PNG-fake" {
		t.Fatalf("file %q %v", b, err)
	}
	// A page has no md: the format is refused.
	code, _, errOut = run(t, Options{Renderer: r}, "export", dir, "--format", "md", "-o", filepath.Join(t.TempDir(), "page.md"))
	if code == 0 || !strings.Contains(errOut, "format") {
		t.Fatalf("md of a page: err %q", errOut)
	}
}
