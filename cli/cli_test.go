package cli

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"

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
	if strings.Join(names, ",") != "check,build,serve" {
		t.Fatalf("commands %v", names)
	}
}
