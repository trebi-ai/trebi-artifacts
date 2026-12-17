package artifacts

import (
	"bytes"
	"context"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"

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
	Warnings     []string     `json:"warnings,omitempty"`
}

// Skip reports whether a file of a folder save stays out of the bundle.
func Skip(rel string) bool {
	for _, seg := range strings.Split(rel, "/") {
		if seg == ".git" || seg == "node_modules" || seg == ".trebi" {
			return true
		}
	}
	return strings.HasPrefix(path.Base(rel), ".trebi-write-")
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
		if _, errs := ParseCanvas(files[entry], mimes); len(errs) > 0 {
			return Report{}, &InvalidError{Fields: errs}
		}
	case KindEmail, KindJSON, KindTable:
		if errs := kind.Validate(files[entry]); len(errs) > 0 {
			return Report{}, &InvalidError{Fields: errs}
		}
	}
	// A page that needs the host runtime or a capability stays on its host.
	for p, raw := range files {
		if usesRuntime(p, raw) {
			rep.Uses = append(rep.Uses, "trebi.use")
		}
	}
	if m != nil && len(m.Capabilities) > 0 {
		if !slices.Contains(rep.Uses, "trebi.use") {
			rep.Uses = append(rep.Uses, "trebi.use")
		}
	}
	for _, raw := range files {
		if bytes.Contains(raw, []byte("window.claude")) || bytes.Contains(raw, []byte("claude.use(")) {
			if !slices.Contains(rep.Uses, "claude.use") {
				rep.Uses = append(rep.Uses, "claude.use")
			}
		}
	}
	slices.Sort(rep.Uses)
	if len(rep.Uses) > 0 {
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

// usesRuntime reports whether a file loads the runtime under /_t/.
func usesRuntime(p string, raw []byte) bool {
	ext := strings.ToLower(path.Ext(p))
	switch ext {
	case ".html", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs":
		return bytes.Contains(raw, []byte("/_t/"))
	}
	return false
}

// loadsRuntime reports whether any page of the bundle loads /_t/.
func loadsRuntime(files map[string][]byte) bool {
	for p, raw := range files {
		if usesRuntime(p, raw) {
			return true
		}
	}
	return false
}

// IsJSXEntry reports whether the entry file is a React page.
func IsJSXEntry(p string) bool { return isJSXEntry(p) }

// IsBuildInput reports whether a build can import the file.
func IsBuildInput(p string) bool { return isBuildInput(p) }

