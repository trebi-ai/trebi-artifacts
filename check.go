package artifacts

import (
	"bytes"
	"context"
	"fmt"
	"io/fs"
	"maps"
	"path"
	"regexp"
	"slices"
	"strings"

	"golang.org/x/net/html"

	"github.com/trebi-ai/trebi-artifacts/elements"
)

// Defaults of the limits of a version.
const (
	DefaultMaxFiles        = 512
	DefaultMaxVersionBytes = 256 << 20
)

// CheckOptions are the limits and the parts that a check uses. A zero value
// is the Trebi default.
type CheckOptions struct {
	MaxBytes int64
	MaxFiles int
	Elements *elements.Library
}

// Tier is what a bundle needs to run.
type Tier string

// Tiers of a bundle.
const (
	TierA Tier = "A"
	TierB Tier = "B"
	TierC Tier = "C"
)

// Report is the result of a check of a bundle.
type Report struct {
	Kind         Kind         `json:"kind"`
	Entry        string       `json:"entry"`
	Tier         Tier         `json:"tier"`
	Uses         []string     `json:"uses,omitempty"`
	Capabilities []Capability `json:"capabilities,omitempty"`
	Files        int          `json:"files"`
	Bytes        int64        `json:"bytes"`
	// Design is true when a canvas has a board of Claude Design (.dc.html).
	Design   bool     `json:"design,omitempty"`
	Warnings []string `json:"warnings,omitempty"`
}

// Skip reports whether a file of a folder save stays out of the bundle. It
// skips the folders of git, of node, and of Trebi, the environment and the
// cache folders of Python, and the compiled Python files.
func Skip(rel string) bool {
	for _, seg := range strings.Split(rel, "/") {
		if _, ok := skipDirs[seg]; ok || (strings.HasPrefix(seg, ".") && strings.HasSuffix(seg, "_cache")) {
			return true
		}
	}
	return strings.HasSuffix(rel, ".pyc") || strings.HasPrefix(path.Base(rel), ".trebi-write-")
}

// skipDirs are the folder names that stay out of a bundle, at each depth.
//
//nolint:gochecknoglobals // static table, never mutated
var skipDirs = map[string]struct{}{
	".git": {}, "node_modules": {}, ".trebi": {},
	".venv": {}, "__pycache__": {}, ".pytest_cache": {}, ".ruff_cache": {}, ".mypy_cache": {}, ".ty": {},
}

// Check runs the put rules of Trebi on a folder, with no store. It walks the
// files, checks the paths and the limits, reads the manifest, finds the kind
// and the entry, and parses a doc or a canvas. Errors: *InvalidError and
// *LimitError.
func Check(ctx context.Context, fsys fs.FS, o CheckOptions) (Report, error) {
	maxBytes, maxFiles := o.MaxBytes, o.MaxFiles
	if maxBytes <= 0 {
		maxBytes = DefaultMaxVersionBytes
	}
	if maxFiles <= 0 {
		maxFiles = DefaultMaxFiles
	}
	files := map[string][]byte{}
	var total int64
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
		info, err := d.Info()
		if err != nil {
			return err
		}
		if info.Size() > maxBytes {
			return &LimitError{What: "version_bytes", Limit: maxBytes}
		}
		raw, err := fs.ReadFile(fsys, p)
		if err != nil {
			return err
		}
		total += int64(len(raw))
		if total > maxBytes {
			return &LimitError{What: "version_bytes", Limit: maxBytes}
		}
		files[p] = raw
		return nil
	})
	if err != nil {
		return Report{}, err
	}
	paths := slices.Sorted(maps.Keys(files))
	if errs := checkPaths(paths); len(errs) > 0 {
		return Report{}, &InvalidError{Fields: errs}
	}
	if len(paths) > maxFiles {
		return Report{}, &LimitError{What: "files", Limit: int64(maxFiles)}
	}
	var m *Manifest
	if raw, ok := files[ManifestPath]; ok {
		parsed, errs := ParseManifest(raw)
		if len(errs) > 0 {
			return Report{}, &InvalidError{Fields: errs}
		}
		m = parsed
	}
	entry, errs := resolveEntry(m, paths)
	if len(errs) > 0 {
		return Report{}, &InvalidError{Fields: errs}
	}
	if m != nil && m.Icon != "" && !slices.Contains(paths, m.Icon) {
		return Report{}, &InvalidError{Fields: []FieldError{{Field: "manifest.icon", Message: fmt.Sprintf("file %s is not in the bundle", m.Icon)}}}
	}
	rep := Report{Entry: entry, Files: len(paths), Bytes: total}
	kind := KindApp
	if m != nil {
		kind = m.Type
	} else {
		head := files[entry]
		if len(head) > 4096 {
			head = head[:4096]
		}
		kind, _ = DetectKind(entry, head)
		if IsJSXEntry(entry) {
			kind = KindApp // one .jsx or .tsx file is a React page
		}
	}
	rep.Kind = kind
	if m != nil {
		for key := range m.Capabilities {
			rep.Capabilities = append(rep.Capabilities, Capability(key))
		}
		slices.Sort(rep.Capabilities)
		if m.Elements != "" && o.Elements != nil && !o.Elements.Has("elements", m.Elements) {
			return Report{}, &InvalidError{Fields: []FieldError{{Field: "manifest.elements", Message: "Trebi has no elements version " + m.Elements}}}
		}
	}
	switch kind {
	case KindDoc:
		if _, errs := ParseDoc(files[entry]); len(errs) > 0 {
			return Report{}, &InvalidError{Fields: errs}
		}
	case KindCanvas:
		mimes := map[string]string{}
		for p := range files {
			mimes[p] = fileMIME(p, files[p])
		}
		canvas, errs := ParseCanvas(files[entry], mimes)
		if len(errs) > 0 {
			return Report{}, &InvalidError{Fields: errs}
		}
		rep.Warnings = append(rep.Warnings, canvas.Warnings...)
		// A comment follows an element to the next version by its data-oid, so each value names one element of a board.
		plain, named := 0, false
		for _, p := range slices.Sorted(maps.Keys(canvas.Boards)) {
			b := canvas.Boards[p]
			if isDCBoard(p) {
				continue
			}
			plain++
			// A board that runs a script and does not say that it is interactive gets a warning.
			if !b.Interactive && boardRuns(files[p]) {
				rep.Warnings = append(rep.Warnings, FieldError{Field: p, Message: `the board has a script and no is_interactive. Set "is_interactive": true when its controls work.`}.String())
			}
			// Each data-oid names one element of a board: a second element with it gets a warning.
			count := map[string]int{}
			for _, oid := range dataOIDs(files[p]) {
				if count[oid]++; count[oid] == 2 {
					rep.Warnings = append(rep.Warnings, FieldError{Field: p, Message: fmt.Sprintf("data-oid %q is on two elements; give each element its own", oid)}.String())
				}
			}
			named = named || len(count) > 0
		}
		if plain > 0 && !named {
			rep.Warnings = append(rep.Warnings, FieldError{Field: "canvas.boards", Message: "no element has data-oid; a comment cannot follow an element to the next version"}.String())
		}
		// A Design canvas has no Use: the host adds its own reader when it serves a board.
		for p := range canvas.Boards {
			if isDCBoard(p) {
				rep.Design = true
				break
			}
		}
	case KindEmail, KindJSON, KindTable:
		if errs := kind.Validate(files[entry]); len(errs) > 0 {
			return Report{}, &InvalidError{Fields: errs}
		}
	}
	// A page that needs the host runtime or a capability stays on its host.
	// The runtime and the Claude bridge count only where a browser runs code.
	parts := make(map[string]scriptParts, len(files))
	for p, raw := range files {
		parts[p] = scriptsOf(p, raw)
	}
	for _, sp := range parts {
		if usesRuntime(sp) {
			rep.Uses = append(rep.Uses, "trebi.use")
			break
		}
	}
	if m != nil && len(m.Capabilities) > 0 {
		if !slices.Contains(rep.Uses, "trebi.use") {
			rep.Uses = append(rep.Uses, "trebi.use")
		}
	}
	for _, sp := range parts {
		if usesClaude(sp) {
			rep.Uses = append(rep.Uses, "claude.use")
			break
		}
	}
	slices.Sort(rep.Uses)
	// An app with no entry has only its views, which need its host.
	if len(rep.Uses) > 0 || entry == "" {
		rep.Tier = TierC
	} else if kind == KindDoc || kind == KindCanvas || (m != nil && m.Report != nil) || IsJSXEntry(entry) || loadsRuntime(files) {
		rep.Tier = TierB
	} else {
		rep.Tier = TierA
	}
	if IsJSXEntry(entry) && o.Elements != nil {
		sources := map[string][]byte{}
		for p, raw := range files {
			if IsBuildInput(p) {
				sources[p] = raw
			}
		}
		build, err := NewJSXBuilder(importMapOf(o.Elements)).Build(ctx, sources, entry)
		if err != nil {
			return Report{}, err
		}
		rep.Warnings = build.Warnings
	}
	return rep, nil
}

// scriptParts holds the parts of one file where a browser runs code or loads
// code from. Srcs holds the URLs that load code: script src, link href with
// rel stylesheet, modulepreload or preload, and the import specifiers of Code.
// Code holds the source text that the browser runs.
type scriptParts struct {
	Srcs []string
	Code [][]byte
}

var importPatterns = []*regexp.Regexp{
	regexp.MustCompile(`\bimport\s*["']([^"']+)["']`),
	regexp.MustCompile(`\bfrom\s*["']([^"']+)["']`),
	regexp.MustCompile(`\bimport\s*\(\s*["']([^"']+)["']`),
}

// scriptsOf gives the script parts of one file. A script file is all Code. An
// HTML file goes through the tokenizer: the text of each script of a code
// type, and the value of each on* attribute, is Code; script src and the href
// of a link that loads code go in Srcs. Each other file type gives an empty
// value. A tokenizer error ends the scan of that file.
func scriptsOf(p string, raw []byte) scriptParts {
	var sp scriptParts
	switch strings.ToLower(path.Ext(p)) {
	case ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx":
		sp.Code = append(sp.Code, raw)
		sp.Srcs = appendImports(nil, raw)
		return sp
	case ".html", ".htm":
	default:
		return sp
	}
	z := html.NewTokenizer(bytes.NewReader(raw))
	inScript := false
	for {
		switch z.Next() {
		case html.ErrorToken:
			sp.Srcs = appendImports(sp.Srcs, sp.Code...)
			return sp
		case html.StartTagToken, html.SelfClosingTagToken:
			name, _ := z.TagName()
			tag := strings.ToLower(string(name))
			var src, href, rel, typ string
			hasSrc, hasHref, hasRel, hasType := false, false, false, false
			more := true
			for more {
				key, val, moreAttr := z.TagAttr()
				more = moreAttr
				k := strings.ToLower(string(key))
				switch k {
				case "src":
					src, hasSrc = string(val), true
				case "href":
					href, hasHref = string(val), true
				case "rel":
					rel, hasRel = string(val), true
				case "type":
					typ, hasType = string(val), true
				}
				if len(k) > 2 && strings.HasPrefix(k, "on") {
					sp.Code = append(sp.Code, []byte(string(val)))
				}
			}
			switch tag {
			case "script":
				inScript = !hasType || scriptTypeIsCode(typ)
				if hasSrc {
					sp.Srcs = append(sp.Srcs, src)
				}
			case "link":
				if hasHref && hasRel && linkRelIsCode(rel) {
					sp.Srcs = append(sp.Srcs, href)
				}
			}
		case html.TextToken:
			if inScript {
				sp.Code = append(sp.Code, z.Text())
			}
		case html.EndTagToken:
			if name, _ := z.TagName(); strings.EqualFold(string(name), "script") {
				inScript = false
			}
		}
	}
}

// boardRuns reports whether a board page holds a script element that runs: one
// with no type or a type of code, and with no src from /_t/ (a script of the
// library). A data block, such as type="application/json", does not count.
func boardRuns(page []byte) bool {
	z := html.NewTokenizer(bytes.NewReader(page))
	for {
		switch z.Next() {
		case html.ErrorToken:
			return false
		case html.StartTagToken, html.SelfClosingTagToken:
			name, _ := z.TagName()
			if !strings.EqualFold(string(name), "script") {
				continue
			}
			var typ, from string
			hasSrc := false
			for more := true; more; {
				key, val, next := z.TagAttr()
				more = next
				switch strings.ToLower(string(key)) {
				case "type":
					typ = string(val)
				case "src":
					from, hasSrc = string(val), true
				}
			}
			switch strings.ToLower(strings.TrimSpace(typ)) {
			case "", "module", "text/javascript", "application/javascript":
				if hasSrc && strings.HasPrefix(from, "/_t/") {
					continue
				}
				return true
			}
		}
	}
}

// dataOIDs lists the value of data-oid on each start tag of a page, in the
// order of the document. A tokenizer error ends the scan.
func dataOIDs(page []byte) []string {
	var out []string
	z := html.NewTokenizer(bytes.NewReader(page))
	for {
		switch z.Next() {
		case html.ErrorToken:
			return out
		case html.StartTagToken:
			for more := true; more; {
				key, val, next := z.TagAttr()
				more = next
				if string(key) == "data-oid" {
					out = append(out, string(val))
				}
			}
		}
	}
}

// scriptTypeIsCode reports whether a script type holds code that a browser
// runs.
func scriptTypeIsCode(typ string) bool {
	switch strings.ToLower(strings.TrimSpace(typ)) {
	case "module", "text/javascript", "application/javascript", "text/babel", "text/jsx":
		return true
	}
	return false
}

// linkRelIsCode reports whether a link rel loads code.
func linkRelIsCode(rel string) bool {
	for _, field := range strings.Fields(strings.ToLower(rel)) {
		switch field {
		case "stylesheet", "modulepreload", "preload":
			return true
		}
	}
	return false
}

// appendImports adds the import specifiers of code to dst, once each.
func appendImports(dst []string, codes ...[]byte) []string {
	for _, code := range codes {
		for _, re := range importPatterns {
			for _, m := range re.FindAllSubmatch(code, -1) {
				spec := string(m[1])
				if !slices.Contains(dst, spec) {
					dst = append(dst, spec)
				}
			}
		}
	}
	return dst
}

// usesRuntime reports whether a script part loads the runtime under /_t/.
func usesRuntime(sp scriptParts) bool {
	for _, src := range sp.Srcs {
		if strings.HasPrefix(src, "/_t/") {
			return true
		}
	}
	for _, code := range sp.Code {
		if bytes.Contains(code, []byte("/_t/")) {
			return true
		}
	}
	return false
}

// usesClaude reports whether a script part calls the Claude bridge.
func usesClaude(sp scriptParts) bool {
	for _, code := range sp.Code {
		if bytes.Contains(code, []byte("window.claude")) || bytes.Contains(code, []byte("claude.use(")) {
			return true
		}
	}
	return false
}

// loadsRuntime reports whether any page of the bundle loads /_t/.
func loadsRuntime(files map[string][]byte) bool {
	for p, raw := range files {
		if usesRuntime(scriptsOf(p, raw)) {
			return true
		}
	}
	return false
}

// IsJSXEntry reports whether the entry file is a React page.
func IsJSXEntry(p string) bool { return isJSXEntry(p) }

// IsBuildInput reports whether a build can import the file.
func IsBuildInput(p string) bool { return isBuildInput(p) }
