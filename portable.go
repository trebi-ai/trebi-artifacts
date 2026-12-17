package artifacts

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/trebi-ai/trebi-artifacts/elements"
)

// PortableOptions are the options of a portable build.
type PortableOptions struct {
	// Out is the folder that receives the build. It must be absent or empty.
	Out string
	// Data is the JSON data of a report. A nil Data gives the placeholder of
	// a report with no data.
	Data []byte
	// Elements checks the version of the elements that a manifest pins.
	Elements *elements.Library
}

// Portable is the result of a portable build. Files are the paths of the
// files in Out. Static is true when the build is one HTML page that shows a
// doc or a report and needs no runtime.
type Portable struct {
	Report Report   `json:"report"`
	Files  []string `json:"files"`
	Static bool     `json:"static"`
}

// NeedsHostError says that the bundle needs a host: it uses a capability
// that only a host answers.
type NeedsHostError struct{ Uses []string }

func (e *NeedsHostError) Error() string {
	return "the bundle needs a host: " + strings.Join(e.Uses, ", ")
}

// UnsupportedError says that the portable build does not support the bundle
// yet: a canvas, a React page, or a page that loads the runtime.
type UnsupportedError struct{ Kind Kind }

func (e *UnsupportedError) Error() string {
	return fmt.Sprintf("a portable copy of a %s bundle is not supported yet", e.Kind)
}

// BuildPortable makes a copy of a bundle that opens from a folder with no
// host. It runs Check first. A plain HTML page (Tier A) copies its files
// and drops trebi.json; when the entry is not index.html, index.html opens
// the entry. A doc and a report become one index.html. A canvas, a React
// page, and a page that loads /_t/ give *UnsupportedError, and Tier C gives
// *NeedsHostError. Errors: the errors of Check, and an Out that exists and
// is not empty.
func BuildPortable(ctx context.Context, fsys fs.FS, o PortableOptions) (Portable, error) {
	rep, err := Check(ctx, fsys, CheckOptions{Elements: o.Elements})
	if err != nil {
		return Portable{}, err
	}
	if rep.Tier == TierC {
		return Portable{Report: rep}, &NeedsHostError{Uses: rep.Uses}
	}
	if err := checkPortableOut(o.Out); err != nil {
		return Portable{Report: rep}, err
	}
	files, err := readBundle(fsys)
	if err != nil {
		return Portable{Report: rep}, err
	}
	var m *Manifest
	if raw, ok := files[ManifestPath]; ok {
		m, _ = ParseManifest(raw) // Check read it already
	}
	switch {
	case m != nil && m.Report != nil:
		return buildReport(ctx, fsys, files, *m.Report, rep, o)
	case rep.Kind == KindDoc || rep.Kind == KindMarkdown:
		return buildDoc(ctx, fsys, files, rep, o)
	case rep.Kind == KindCanvas || IsJSXEntry(rep.Entry) || loadsRuntime(files):
		return Portable{Report: rep}, &UnsupportedError{Kind: rep.Kind}
	}
	return copyBundle(files, rep, o)
}

// checkPortableOut refuses an Out that exists and is not empty.
func checkPortableOut(out string) error {
	if out == "" {
		return invalid("out", "is required")
	}
	entries, err := os.ReadDir(out)
	if err == nil && len(entries) > 0 {
		return invalid("out", "%s exists and is not empty", out)
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// readBundle reads the files of a bundle that Check accepts.
func readBundle(fsys fs.FS) (map[string][]byte, error) {
	files := map[string][]byte{}
	err := fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if p != "." && Skip(p+"/") {
				return fs.SkipDir
			}
			return nil
		}
		if Skip(p) {
			return nil
		}
		raw, err := fs.ReadFile(fsys, p)
		if err != nil {
			return err
		}
		files[p] = raw
		return nil
	})
	return files, err
}

// copyBundle copies a plain page. trebi.json goes, and index.html opens the
// entry when the entry has another path.
func copyBundle(files map[string][]byte, rep Report, o PortableOptions) (Portable, error) {
	out := map[string][]byte{}
	for p, raw := range files {
		if p != ManifestPath {
			out[p] = raw
		}
	}
	if rep.Entry != "index.html" {
		if strings.HasPrefix(fileMIME(rep.Entry, files[rep.Entry]), "text/html") {
			out["index.html"] = files[rep.Entry]
		} else {
			out["index.html"] = []byte(entryPage(rep.Entry))
		}
	}
	if err := writePortable(o.Out, out); err != nil {
		return Portable{Report: rep}, err
	}
	return Portable{Report: rep, Files: slices.Sorted(maps.Keys(out))}, nil
}

// entryPage opens a file that is not a page.
func entryPage(entry string) string {
	name := path.Base(entry)
	return "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<title>" + html.EscapeString(name) + "</title>\n" +
		"<meta http-equiv=\"refresh\" content=\"0; url=" + html.EscapeString(entry) + "\">\n</head>\n" +
		"<body><p><a href=\"" + html.EscapeString(entry) + "\">" + html.EscapeString(name) + "</a></p></body>\n</html>\n"
}

// buildDoc writes a doc as one index.html.
func buildDoc(ctx context.Context, fsys fs.FS, files map[string][]byte, rep Report, o PortableOptions) (Portable, error) {
	title := strings.TrimSuffix(path.Base(rep.Entry), path.Ext(rep.Entry))
	return exportPortable(ctx, fsys, files[rep.Entry], title, rep, o)
}

// buildReport renders a report with the data and writes it as one
// index.html. The data is o.Data, else the data file of the bundle. With no
// data, the page is the placeholder of a report with no data.
func buildReport(ctx context.Context, fsys fs.FS, files map[string][]byte, spec ReportSpec, rep Report, o PortableOptions) (Portable, error) {
	t, err := LoadReport(fsys, spec)
	if err != nil {
		return Portable{Report: rep}, err
	}
	raw := bytes.Clone(o.Data)
	if len(raw) == 0 {
		raw = t.data
	}
	var data map[string]any
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &data); err != nil {
			return Portable{Report: rep}, invalid("data", "is not a JSON object: %s", err)
		}
	}
	out, err := t.Render(data, RenderOptions{Field: "data"})
	if err != nil {
		return Portable{Report: rep}, err
	}
	title := strings.TrimSuffix(path.Base(rep.Entry), path.Ext(rep.Entry))
	return exportPortable(ctx, fsys, out.Markdown, cmp.Or(out.Subject, title), rep, o)
}

// exportPortable writes one doc as index.html.
func exportPortable(ctx context.Context, fsys fs.FS, doc []byte, title string, rep Report, o PortableOptions) (Portable, error) {
	file, err := Export(ctx, ExportSource{Name: "index", Title: title, Doc: doc, Files: fsys}, ExportOptions{Format: ExportHTML})
	if err != nil {
		return Portable{Report: rep}, err
	}
	if err := writePortable(o.Out, map[string][]byte{file.Name: file.Body}); err != nil {
		return Portable{Report: rep}, err
	}
	return Portable{Report: rep, Files: []string{file.Name}, Static: true}, nil
}

// writePortable writes the files into out. It makes the folders that the
// paths need.
func writePortable(out string, files map[string][]byte) error {
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	for _, p := range slices.Sorted(maps.Keys(files)) {
		full := filepath.Join(out, filepath.FromSlash(p))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(full, files[p], 0o644); err != nil {
			return err
		}
	}
	return nil
}
