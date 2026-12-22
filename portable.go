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
	"regexp"
	"slices"
	"strings"
	"sync"

	"github.com/trebi-ai/trebi-artifacts/elements"
)

// PortableOptions are the options of a portable build.
type PortableOptions struct {
	// Out is the folder that receives the build. It must be absent or empty.
	Out string
	// Data is the JSON data of a report. A nil Data gives the placeholder of
	// a report with no data.
	Data []byte
	// Elements checks the version of the elements that a manifest pins. A
	// nil Elements uses the library that the module embeds.
	Elements *elements.Library
	// Assets adds the assets of the runtime builds, such as the DuckDB WASM.
	Assets bool
}

// Portable is the result of a portable build. Files are the paths of the
// files in Out. Static is true when the build is one HTML page that shows a
// doc or a report and needs no runtime. Runtime lists the runtime builds
// that the copy holds under t/.
type Portable struct {
	Report  Report   `json:"report"`
	Files   []string `json:"files"`
	Static  bool     `json:"static"`
	Runtime []string `json:"runtime,omitempty"`
}

// NeedsHostError says that the bundle needs a host: it uses a capability
// that only a host answers.
type NeedsHostError struct{ Uses []string }

func (e *NeedsHostError) Error() string {
	return "the bundle needs a host: " + strings.Join(e.Uses, ", ")
}

// UnsupportedError says that the portable build does not support the bundle.
// The build no longer returns it: a React page, a canvas, and a page that
// loads /_t/ now get a portable copy. It stays for a caller that checks it.
type UnsupportedError struct{ Kind Kind }

func (e *UnsupportedError) Error() string {
	return fmt.Sprintf("a portable copy of a %s bundle is not supported yet", e.Kind)
}

// embeddedLibrary is the library of the packs that the module embeds. A
// caller that passes no Elements gets it, so the CLI and a host that embed
// the module need no library of their own.
var embeddedLibrary = sync.OnceValues(func() (*elements.Library, error) {
	return elements.New(elements.FS())
})

// BuildPortable makes a copy of a bundle that opens from a folder with no
// host. It runs Check first. A plain HTML page (Tier A) copies its files
// and drops trebi.json; when the entry is not index.html, index.html opens
// the entry. A doc and a report become one index.html. A React page gets
// its shell, its build under t/build/, and the runtime files that it loads
// under t/. A canvas gets the viewer, its boards, and the runtime files
// that they load under t/. A page that loads /_t/ and declares no
// capability gets the same runtime and its /_t/ paths become relative
// ones. A bundle that needs a host gives *NeedsHostError. Errors: the
// errors of Check, and an Out that exists and is not empty.
func BuildPortable(ctx context.Context, fsys fs.FS, o PortableOptions) (Portable, error) {
	if o.Elements == nil {
		lib, err := embeddedLibrary()
		if err != nil {
			return Portable{}, err
		}
		o.Elements = lib
	}
	rep, err := Check(ctx, fsys, CheckOptions{Elements: o.Elements})
	if err != nil {
		return Portable{}, err
	}
	if rep.Tier == TierC && !portableRuntime(rep) {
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
	case rep.Entry == "":
		return Portable{Report: rep}, &NeedsHostError{Uses: []string{"views"}}
	case m != nil && m.Report != nil:
		return buildReport(ctx, fsys, files, *m.Report, rep, o)
	case rep.Kind == KindDoc || rep.Kind == KindMarkdown:
		return buildDoc(ctx, fsys, files, rep, o)
	case rep.Kind == KindCanvas:
		return buildCanvas(files, m, rep, o)
	case IsJSXEntry(rep.Entry):
		return buildReact(ctx, files, rep, o)
	case rep.Tier == TierC:
		return buildRuntimePage(files, rep, o)
	}
	return copyBundle(files, rep, o)
}

// portableRuntime reports whether a Tier C bundle needs only the runtime:
// it declares no capability and does not use the Claude bridge.
func portableRuntime(rep Report) bool {
	if slices.Contains(rep.Uses, "claude.use") {
		return false
	}
	return len(rep.Capabilities) == 0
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
	return Portable{Report: rep, Files: sortedKeys(out)}, nil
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

// buildCanvas makes a portable copy of a canvas: the viewer page as
// index.html, the canvas file at canvas.json, each HTML board with the board
// script, and the elements build under t/.
func buildCanvas(files map[string][]byte, m *Manifest, rep Report, o PortableOptions) (Portable, error) {
	major := "1"
	if m != nil && m.Elements != "" {
		major = m.Elements
	}
	key := "elements@" + major
	if err := checkRuntimeFolder(files); err != nil {
		return Portable{Report: rep}, err
	}
	if err := checkIndexFree(files); err != nil {
		return Portable{Report: rep}, err
	}
	page, err := o.Elements.ReadFile(key, "canvas.html")
	if err != nil {
		return Portable{Report: rep}, fmt.Errorf("the viewer of elements %s: %w", major, err)
	}
	out := map[string][]byte{}
	for p, raw := range files {
		if p != ManifestPath {
			out[p] = raw
		}
	}
	out["index.html"] = page
	if rep.Entry != CanvasEntry {
		out[CanvasEntry] = files[rep.Entry]
	}
	mimes := map[string]string{}
	for p := range files {
		mimes[p] = fileMIME(p, files[p])
	}
	canvas, errs := ParseCanvas(files[rep.Entry], mimes)
	if len(errs) > 0 {
		return Portable{Report: rep}, &InvalidError{Fields: errs}
	}
	for _, p := range slices.Sorted(maps.Keys(canvas.Boards)) {
		if len(files[p]) <= maxBoardPage && strings.HasPrefix(mimes[p], "text/html") {
			out[p] = boardPage(files[p], major)
		}
	}
	roots, _ := runtimePathsIn(page)
	for _, p := range slices.Sorted(maps.Keys(canvas.Boards)) {
		if board, ok := out[p]; ok && strings.HasPrefix(mimes[p], "text/html") {
			more, _ := runtimePathsIn(board)
			roots = append(roots, more...)
		}
	}
	rt, keys, skipped, err := runtimeFiles(o.Elements, roots, ImportMap{}, o.Assets)
	if err != nil {
		return Portable{Report: rep}, err
	}
	maps.Copy(out, rt)
	rep.Warnings = append(rep.Warnings, assetWarnings(skipped)...)
	rewritePortable(out)
	if err := writePortable(o.Out, out); err != nil {
		return Portable{Report: rep}, err
	}
	return Portable{Report: rep, Files: sortedKeys(out), Runtime: keys}, nil
}

// buildReact makes a portable copy of a React page: the shell page as
// index.html, the build under t/build/, the other files of the bundle, and
// the react and elements builds under t/.
func buildReact(ctx context.Context, files map[string][]byte, rep Report, o PortableOptions) (Portable, error) {
	if err := checkRuntimeFolder(files); err != nil {
		return Portable{Report: rep}, err
	}
	if err := checkIndexFree(files); err != nil {
		return Portable{Report: rep}, err
	}
	sources := map[string][]byte{}
	for p, raw := range files {
		if IsBuildInput(p) {
			sources[p] = raw
		}
	}
	imports := importMapOf(o.Elements)
	build, err := NewJSXBuilder(imports).Build(ctx, sources, rep.Entry)
	if err != nil {
		return Portable{Report: rep}, err
	}
	out := map[string][]byte{}
	for p, raw := range files {
		if p != ManifestPath && p != rep.Entry {
			out[p] = raw
		}
	}
	title := strings.TrimSuffix(path.Base(rep.Entry), path.Ext(rep.Entry))
	page := NewJSXBuilder(imports).Page(title, build)
	out["index.html"] = bytes.ReplaceAll(page, []byte("__build/"), []byte("t/build/"))
	out["t/build/app.js"] = build.JS
	if len(build.CSS) > 0 {
		out["t/build/app.css"] = build.CSS
	}
	roots, _ := runtimePathsIn(page)
	roots = append(roots, runtimeImports(build.JS, imports)...)
	rt, keys, skipped, err := runtimeFiles(o.Elements, roots, imports, o.Assets)
	if err != nil {
		return Portable{Report: rep}, err
	}
	maps.Copy(out, rt)
	rep.Warnings = append(rep.Warnings, assetWarnings(skipped)...)
	rewritePortable(out)
	if err := writePortable(o.Out, out); err != nil {
		return Portable{Report: rep}, err
	}
	return Portable{Report: rep, Files: sortedKeys(out), Runtime: keys}, nil
}

// buildRuntimePage makes a portable copy of a page that loads /_t/ and
// declares no capability: the files of the bundle, the runtime builds that
// it names under t/, and the /_t/ paths rewritten as relative ones.
func buildRuntimePage(files map[string][]byte, rep Report, o PortableOptions) (Portable, error) {
	roots, ok := runtimePaths(files)
	if !ok {
		return Portable{Report: rep}, &NeedsHostError{Uses: rep.Uses}
	}
	for _, root := range roots {
		build, _, ok := strings.Cut(root, "/")
		if !ok {
			return Portable{Report: rep}, &NeedsHostError{Uses: rep.Uses}
		}
		lib, major, ok := strings.Cut(build, "@")
		if !ok || !o.Elements.Has(lib, major) {
			return Portable{Report: rep}, &NeedsHostError{Uses: rep.Uses}
		}
	}
	if err := checkRuntimeFolder(files); err != nil {
		return Portable{Report: rep}, err
	}
	out := map[string][]byte{}
	for p, raw := range files {
		if p != ManifestPath {
			out[p] = raw
		}
	}
	if rep.Entry != "index.html" {
		if err := checkIndexFree(files); err != nil {
			return Portable{Report: rep}, err
		}
		if strings.HasPrefix(fileMIME(rep.Entry, files[rep.Entry]), "text/html") {
			out["index.html"] = files[rep.Entry]
		} else {
			out["index.html"] = []byte(entryPage(rep.Entry))
		}
	}
	rt, keys, skipped, err := runtimeFiles(o.Elements, roots, ImportMap{}, o.Assets)
	if err != nil {
		return Portable{Report: rep}, err
	}
	maps.Copy(out, rt)
	rep.Warnings = append(rep.Warnings, assetWarnings(skipped)...)
	rewritePortable(out)
	if err := writePortable(o.Out, out); err != nil {
		return Portable{Report: rep}, err
	}
	return Portable{Report: rep, Files: sortedKeys(out), Runtime: keys}, nil
}

// checkRuntimeFolder refuses a bundle that already holds t or a file under
// t/, because the copy needs that folder for the runtime.
func checkRuntimeFolder(files map[string][]byte) error {
	for _, p := range slices.Sorted(maps.Keys(files)) {
		if p == "t" || strings.HasPrefix(p, "t/") {
			return invalid("files."+p, "the portable copy needs the folder t/ for the runtime")
		}
	}
	return nil
}

// checkIndexFree refuses a bundle that already holds index.html when the
// copy writes that file.
func checkIndexFree(files map[string][]byte) error {
	if _, ok := files["index.html"]; ok {
		return invalid("files.index.html", "the portable copy writes index.html for this page; rename the file")
	}
	return nil
}

// runtimeFiles copies the runtime files that roots name and the static
// import closure of each under t/<lib>@<major>/. A root is
// "<lib>@<major>/<name>". It returns the files, the keys that it holds, and
// the number of asset files that it leaves out for each key. A lazy import
// of a runtime file stays out: the copy holds the files that the entry
// loads, not every part of the build. The assets of a build come only with
// assets.
func runtimeFiles(lib *elements.Library, roots []string, m ImportMap, assets bool) (map[string][]byte, []string, map[string]int, error) {
	out := map[string][]byte{}
	skipped := map[string]int{}
	seen := map[string]bool{}
	keys := map[string]bool{}
	var add func(string) error
	add = func(p string) error {
		if seen[p] {
			return nil
		}
		key, name, ok := strings.Cut(p, "/")
		if !ok {
			return fmt.Errorf("the runtime path %s is not a build file", p)
		}
		b, ok := lib.Build(key)
		if !ok {
			return fmt.Errorf("the runtime build %s is not in the library", key)
		}
		if _, ok := b.Files[name]; !ok {
			return nil
		}
		seen[p] = true
		keys[key] = true
		if !assets && strings.HasPrefix(name, "assets/") {
			return nil
		}
		raw, err := lib.ReadFile(key, name)
		if err != nil {
			return fmt.Errorf("the runtime build %s: %w", key, err)
		}
		out["t/"+p] = raw
		if pre, ok := lib.Preload(key); ok {
			for _, f := range pre.Entries[name] {
				if err := add(key + "/" + f); err != nil {
					return err
				}
			}
		}
		kind := "js"
		switch strings.ToLower(path.Ext(p)) {
		case ".css":
			kind = "css"
		case ".html", ".htm":
			kind = "html"
		}
		for _, ref := range runtimeRefs(p, raw) {
			if k, n, ok := resolveRuntimeRef(ref, key, name, m, kind); ok {
				if err := add(k + "/" + n); err != nil {
					return err
				}
			}
		}
		return nil
	}
	for _, root := range roots {
		if err := add(root); err != nil {
			return nil, nil, nil, err
		}
	}
	if assets {
		for key := range keys {
			b, _ := lib.Build(key)
			for name := range b.Files {
				if strings.HasPrefix(name, "assets/") {
					if err := add(key + "/" + name); err != nil {
						return nil, nil, nil, err
					}
				}
			}
		}
	} else {
		for key := range keys {
			b, _ := lib.Build(key)
			for name := range b.Files {
				if strings.HasPrefix(name, "assets/") {
					skipped[key]++
				}
			}
		}
	}
	return out, slices.Sorted(maps.Keys(keys)), skipped, nil
}

// assetWarnings tells which assets the copy leaves out.
func assetWarnings(skipped map[string]int) []string {
	var out []string
	for _, key := range slices.Sorted(maps.Keys(skipped)) {
		out = append(out, fmt.Sprintf("the portable copy leaves out %d asset files of %s; build with --assets to add them", skipped[key], key))
	}
	return out
}

// runtimePathRE is a runtime file: /_t/<lib>@<major>/<name>.
var runtimePathRE = regexp.MustCompile(`^/_t/([A-Za-z0-9._-]+@[0-9]+)/([A-Za-z0-9._@/-]+)`)

// importmapRE is an import map script. Its paths are mappings, not loads.
var importmapRE = regexp.MustCompile(`(?is)<script[^>]*type=["']importmap["'][^>]*>.*?</script>`)

// jsImportRE is a static or dynamic import of a JS file.
var jsImportRE = regexp.MustCompile(`(?:from|import|require)\s*\(?\s*["']([^"']+)["']`)

// jsURLRE is a URL that a JS file builds next to itself.
var jsURLRE = regexp.MustCompile(`new URL\(\s*["']([^"']+)["']`)

// cssImportRE is a CSS import.
var cssImportRE = regexp.MustCompile(`@import\s+["']([^"']+)["']`)

// cssURLRE is a CSS url().
var cssURLRE = regexp.MustCompile(`url\(\s*["']?([^"')]+)["']?\s*\)`)

// htmlSrcRE is the src or href of an HTML tag.
var htmlSrcRE = regexp.MustCompile(`(?:src|href)\s*=\s*["']([^"']+)["']`)

// htmlFromRE is an import or export of an inline HTML script.
var htmlFromRE = regexp.MustCompile(`(?:from|import)\s*["']([^"']+)["']`)

// runtimePath turns a /_t/ path into "<lib>@<major>/<name>".
func runtimePath(ref string) (string, bool) {
	m := runtimePathRE.FindStringSubmatch(ref)
	if m == nil {
		return "", false
	}
	return m[1] + "/" + m[2], true
}

// runtimePathsIn lists the runtime files that a text names. ok is false
// when it names /_t/ with a path that is not a build file. An import map
// stays out: its paths are mappings, not loads.
func runtimePathsIn(raw []byte) ([]string, bool) {
	raw = importmapRE.ReplaceAll(raw, nil)
	var paths []string
	ok := true
	for len(raw) > 0 {
		i := bytes.Index(raw, []byte("/_t/"))
		if i < 0 {
			break
		}
		if i > 0 && runtimeProtected(raw[i-1]) {
			raw = raw[i+4:]
			continue
		}
		m := runtimePathRE.FindSubmatch(raw[i:])
		if m == nil {
			ok = false
		} else {
			paths = append(paths, string(m[1])+"/"+string(m[2]))
		}
		raw = raw[i+4:]
	}
	return paths, ok
}

// runtimePaths lists the runtime files that the text files of a bundle name.
// ok is false when a file names /_t/ with a path that is not a build file.
func runtimePaths(files map[string][]byte) ([]string, bool) {
	set := map[string]bool{}
	ok := true
	for p, raw := range files {
		if !isTextPath(p) {
			continue
		}
		paths, good := runtimePathsIn(raw)
		if !good {
			ok = false
		}
		for _, path := range paths {
			set[path] = true
		}
	}
	return slices.Sorted(maps.Keys(set)), ok
}

// runtimeImports lists the runtime files that a JS build imports. A bare
// specifier resolves through the import map.
func runtimeImports(raw []byte, m ImportMap) []string {
	var out []string
	for _, ref := range matchGroup(jsImportRE, string(raw)) {
		if p, ok := runtimePath(ref); ok {
			out = append(out, p)
			continue
		}
		if v, ok := m.Imports[ref]; ok {
			if p, ok := runtimePath(v); ok {
				out = append(out, p)
			}
		}
	}
	return out
}

// runtimeRefs lists the static references of a runtime file. A dynamic
// import stays out: it is a lazy part of the build.
func runtimeRefs(p string, raw []byte) []string {
	s := string(raw)
	var out []string
	switch strings.ToLower(path.Ext(p)) {
	case ".js", ".mjs", ".cjs":
		out = append(out, matchGroup(jsStaticRE, s)...)
		out = append(out, matchGroup(jsURLRE, s)...)
	case ".css":
		out = append(out, matchGroup(cssImportRE, s)...)
		out = append(out, matchGroup(cssURLRE, s)...)
	case ".html", ".htm":
		out = append(out, matchGroup(htmlSrcRE, s)...)
		out = append(out, matchGroup(htmlFromRE, s)...)
	}
	return out
}

// jsStaticRE is a static import of a JS file. It does not match the dynamic
// import( "..." ).
var jsStaticRE = regexp.MustCompile(`(?:from|import|require)\s*["']([^"']+)["']`)

// matchGroup lists the first group of each match of re.
func matchGroup(re *regexp.Regexp, raw string) []string {
	var out []string
	for _, m := range re.FindAllStringSubmatch(raw, -1) {
		out = append(out, m[1])
	}
	return out
}

// resolveRuntimeRef resolves a reference from the runtime file key/name.
// kind is the extension of the file: js, css, or html.
func resolveRuntimeRef(ref, key, name string, m ImportMap, kind string) (string, string, bool) {
	ref = strings.TrimSpace(ref)
	if i := strings.IndexAny(ref, "?#"); i >= 0 {
		ref = ref[:i]
	}
	if ref == "" {
		return "", "", false
	}
	if p, ok := runtimePath(ref); ok {
		return cutRuntime(p)
	}
	if v, ok := m.Imports[ref]; ok {
		if p, ok := runtimePath(v); ok {
			return cutRuntime(p)
		}
	}
	if strings.HasPrefix(ref, "./") || strings.HasPrefix(ref, "../") {
		p := path.Clean(path.Join(key, path.Dir(name), ref))
		if strings.HasPrefix(p, key+"/") {
			return cutRuntime(p)
		}
	}
	if kind == "css" && !strings.HasPrefix(ref, "/") && !strings.Contains(ref, "://") {
		p := path.Clean(path.Join(key, path.Dir(name), ref))
		if strings.HasPrefix(p, key+"/") {
			return cutRuntime(p)
		}
	}
	return "", "", false
}

// cutRuntime splits a runtime path into its key and its name.
func cutRuntime(p string) (string, string, bool) {
	key, name, ok := strings.Cut(p, "/")
	if !ok || key == "" || name == "" {
		return "", "", false
	}
	return key, name, true
}

// rewritePortable rewrites the /_t/ paths of each text file of out as paths
// that are relative to the folder of the file.
func rewritePortable(out map[string][]byte) {
	for p, raw := range out {
		if isTextPath(p) {
			out[p] = rewriteRuntime(p, raw)
		}
	}
}

// rewriteRuntime replaces each /_t/ of a text file with the relative path of
// the t/ folder of the copy. A /_t/ that follows a word character, a dot, a
// slash, or a dash is part of another path and stays.
func rewriteRuntime(p string, raw []byte) []byte {
	if !bytes.Contains(raw, []byte("/_t/")) {
		return raw
	}
	prefix := []byte(runtimeRel(path.Dir(p)))
	var out []byte
	for len(raw) > 0 {
		i := bytes.Index(raw, []byte("/_t/"))
		if i < 0 {
			out = append(out, raw...)
			break
		}
		if i > 0 && runtimeProtected(raw[i-1]) {
			out = append(out, raw[:i+4]...)
			raw = raw[i+4:]
			continue
		}
		out = append(out, raw[:i]...)
		out = append(out, prefix...)
		raw = raw[i+4:]
	}
	return out
}

// runtimeProtected reports whether c makes a /_t/ part of another path.
func runtimeProtected(c byte) bool {
	return c == '.' || c == '/' || c == '-' || c == '_' ||
		(c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
}

// runtimeRel is the replacement of /_t/ in a file at p: the path of the t/
// folder of the copy, relative to the folder of p, with a slash.
func runtimeRel(dir string) string {
	r := relSlash(dir, "t")
	switch {
	case r == ".":
		return "./"
	case r == ".." || strings.HasPrefix(r, "../"):
		return r + "/"
	default:
		return "./" + r + "/"
	}
}

// relSlash is the path of target relative to dir, both with slashes.
func relSlash(dir, target string) string {
	if dir == "." {
		return target
	}
	d, t := strings.Split(dir, "/"), strings.Split(target, "/")
	i := 0
	for i < len(d) && i < len(t) && d[i] == t[i] {
		i++
	}
	var out []string
	for j := i; j < len(d); j++ {
		out = append(out, "..")
	}
	out = append(out, t[i:]...)
	if len(out) == 0 {
		return "."
	}
	return strings.Join(out, "/")
}

// isTextPath reports whether a rewrite can read and write the file as text.
func isTextPath(p string) bool {
	switch strings.ToLower(path.Ext(p)) {
	case ".html", ".htm", ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".css", ".json", ".map", ".txt", ".md", ".svg", ".xml", ".webmanifest":
		return true
	}
	return false
}

// sortedKeys lists the paths of files in order.
func sortedKeys(files map[string][]byte) []string {
	return slices.Sorted(maps.Keys(files))
}

// writePortable writes the files into out. It makes the folders that the
// paths need.
func writePortable(out string, files map[string][]byte) error {
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	for _, p := range sortedKeys(files) {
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
