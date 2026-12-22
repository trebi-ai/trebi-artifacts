package artifacts

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"image"
	"io"
	"io/fs"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"golang.org/x/net/html"
)

// Relocator holds one version of a bundle and finds in it the anchors of
// older versions. It reads a file at its first use and keeps what it read.
type Relocator struct {
	fsys   fs.FS
	kind   Kind
	entry  string
	canvas *Canvas
	trees  map[string]*html.Node
	sums   map[string][32]byte
	runs   map[string]bool
}

// NewRelocator reads the entry of a version and finds its kind. A canvas also
// reads canvas.json. Errors: the read error of a file, and *InvalidError for a
// bundle with no entry or with a bad canvas.json.
func NewRelocator(fsys fs.FS) (*Relocator, error) {
	var paths []string
	err := fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		switch {
		case err != nil:
			return err
		case d.IsDir():
			if p != "." && Skip(p+"/") {
				return fs.SkipDir
			}
		case !Skip(p):
			paths = append(paths, p)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	var m *Manifest
	if raw, err := fs.ReadFile(fsys, ManifestPath); err == nil {
		parsed, errs := ParseManifest(raw)
		if len(errs) > 0 {
			return nil, &InvalidError{Fields: errs}
		}
		m = parsed
	} else if !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	entry, errs := resolveEntry(m, paths)
	if len(errs) > 0 {
		return nil, &InvalidError{Fields: errs}
	}
	raw, err := fs.ReadFile(fsys, entry)
	if err != nil {
		return nil, err
	}
	r := &Relocator{
		fsys:  fsys,
		entry: entry,
		trees: map[string]*html.Node{},
		sums:  map[string][32]byte{},
		runs:  map[string]bool{},
	}
	if m != nil {
		r.kind = m.Type
	} else {
		r.kind, _ = DetectKind(entry, raw[:min(len(raw), 4096)])
	}
	if r.kind != KindCanvas {
		return r, nil
	}
	// The boards must be HTML files: each one gets the MIME type of its head.
	mimes := make(map[string]string, len(paths))
	for _, p := range paths {
		mimes[p] = fileMIME(p, head(fsys, p))
	}
	canvas, errs := ParseCanvas(raw, mimes)
	if len(errs) > 0 {
		return nil, &InvalidError{Fields: errs}
	}
	r.canvas = &canvas
	return r, nil
}

// head reads the first bytes of a file, for a MIME type. A file that does not
// read gives nil.
func head(fsys fs.FS, p string) []byte {
	f, err := fsys.Open(p)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }()
	buf := make([]byte, 512)
	n, _ := io.ReadFull(f, buf)
	return buf[:n]
}

// Locate finds a in the version of r, in the files of the bundle. origin is
// the version of the comment: it gives the bytes of a picture or of a board
// to compare. last is the locator of the newest earlier row that was found: r
// tries it when a is missing. The status always compares to a. Version stays
// 0: the caller sets the number of its version. Locate never fails: a file
// that is not there, or that does not parse, gives missing.
func (r *Relocator) Locate(a Anchor, origin *Relocator, last *Anchor) AnchorMatch {
	m := r.locate(a, a, origin)
	if last != nil && m.Status == AnchorMissing {
		m = r.locate(*last, a, origin)
	}
	return m
}

// locate finds what in r. The text of a found element compares to the text
// of ref.
func (r *Relocator) locate(what, ref Anchor, origin *Relocator) AnchorMatch {
	a := what
	switch a.Kind() {
	case AnchorCanvas:
		return match(AnchorSame, a)
	case AnchorBoard:
		if sum, ok := r.sum(a.Board); ok {
			if old, had := origin.sum(a.Board); had && sum == old {
				return match(AnchorSame, a)
			}
			return match(AnchorChanged, a, "board")
		}
	case AnchorPoint:
		return r.picture(a, a.Point.Path, a.Point.Src, origin)
	case AnchorRegion:
		if a.Image != nil {
			return r.picture(a, a.Image.Path, a.Image.Src, origin)
		}
		return r.region(a, ref)
	case AnchorText, AnchorBlock:
		if r.kind == KindDoc {
			return r.doc(a, origin)
		}
		if a.Quote != "" {
			return r.text(a)
		}
	case AnchorElement:
		return r.element(a, ref)
	}
	return missing()
}

// pending is the match of a place that a script builds: a browser finds it.
func pending(a Anchor) AnchorMatch { return match(AnchorPending, a) }

func missing() AnchorMatch { return AnchorMatch{Status: AnchorMissing, Check: CheckSource} }

func match(status AnchorStatus, a Anchor, changes ...string) AnchorMatch {
	return AnchorMatch{Status: status, Anchor: &a, Changes: changes, Check: CheckSource}
}

// read gives the bytes of a file of the version. False when there is no such file.
func (r *Relocator) read(p string) ([]byte, bool) {
	if r == nil {
		return nil, false
	}
	raw, err := fs.ReadFile(r.fsys, p)
	return raw, err == nil
}

// sum gives the hash of a file of the version, or false when it is not there.
func (r *Relocator) sum(p string) ([32]byte, bool) {
	if s, ok := r.sums[p]; ok {
		return s, true
	}
	raw, ok := r.read(p)
	if !ok {
		return [32]byte{}, false
	}
	s := sha256.Sum256(raw)
	r.sums[p] = s
	return s, true
}

// tree parses an HTML file of the version once. False when the file is not there.
func (r *Relocator) tree(p string) (*html.Node, bool) {
	if t, ok := r.trees[p]; ok {
		return t, t != nil
	}
	root := (*html.Node)(nil)
	if raw, ok := r.read(p); ok {
		root, _ = html.Parse(bytes.NewReader(raw))
	}
	r.trees[p] = root
	return root, root != nil
}

// scripted reports whether a page builds its elements with a script: a JSX
// entry, a Design board, or a page with a script that runs.
func (r *Relocator) scripted(p string) bool {
	if IsJSXEntry(p) || isDCBoard(p) {
		return true
	}
	if runs, ok := r.runs[p]; ok {
		return runs
	}
	raw, _ := r.read(p)
	r.runs[p] = boardRuns(raw)
	return r.runs[p]
}

// pageOf gives the file that holds an anchor: its board, or else the entry.
// False when the canvas has no such board.
func (r *Relocator) pageOf(a Anchor) (string, bool) {
	if a.Board == "" {
		return r.entry, true
	}
	if r.canvas == nil {
		return "", false
	}
	if _, ok := r.canvas.Boards[a.Board]; !ok {
		return "", false
	}
	return a.Board, true
}

// picture finds a pixel or a region of a picture. The same bytes are same,
// other bytes of the same size are changed, and another size is missing. A
// size that Go cannot read is pending: the browser reads it. A picture that
// is not in the bundle is same when the page still names its address.
func (r *Relocator) picture(a Anchor, p, src string, origin *Relocator) AnchorMatch {
	if p == "" {
		page, ok := r.pageOf(a)
		if !ok || src == "" {
			return missing()
		}
		if r.scripted(page) {
			return pending(a)
		}
		root, ok := r.tree(page)
		if !ok {
			return missing()
		}
		named := false
		each(root, func(n *html.Node) {
			named = named || (n.Data == "img" && attr(n, "src") == src)
		})
		if named {
			return match(AnchorSame, a)
		}
		return missing()
	}
	sum, ok := r.sum(p)
	if !ok {
		return missing()
	}
	if old, had := origin.sum(p); had && sum == old {
		return match(AnchorSame, a)
	}
	size := func(r *Relocator) (Size, bool) {
		raw, _ := r.read(p)
		c, _, err := image.DecodeConfig(bytes.NewReader(raw))
		return Size{W: c.Width, H: c.Height}, err == nil
	}
	now, ok := size(r)
	before, had := size(origin)
	if !ok || !had {
		return pending(a)
	}
	if now != before {
		return missing()
	}
	return match(AnchorChanged, a, "image")
}

// region finds the elements under a region with the order of an element. All
// found with the same text are same, some found or a text that differs is
// changed, and none is missing. A region with no element under it keeps its
// box: it is same while its page is there.
func (r *Relocator) region(a, ref Anchor) AnchorMatch {
	page, ok := r.pageOf(a)
	if !ok {
		return missing()
	}
	if r.scripted(page) {
		return pending(a)
	}
	if len(a.Under) == 0 {
		return match(AnchorSame, a)
	}
	root, ok := r.tree(page)
	if !ok {
		return missing()
	}
	at := a
	at.Under = slices.Clone(a.Under)
	found, changed := 0, false
	for i, u := range a.Under {
		n := findElement(root, u)
		if n == nil {
			continue
		}
		found++
		at.Under[i] = locateNode(n, u.Box)
		changed = changed || (u.Text != "" && at.Under[i].Text != u.Text)
	}
	if found == 0 {
		return missing()
	}
	if changed || found < len(a.Under) {
		return match(AnchorChanged, at)
	}
	return match(AnchorSame, at)
}

// element finds an element by its data-oid, its id, its path, or its text, in
// that order. Its text compares to the text of ref.
func (r *Relocator) element(a, ref Anchor) AnchorMatch {
	page, ok := r.pageOf(a)
	if !ok {
		return missing()
	}
	if r.scripted(page) {
		return pending(a)
	}
	root, ok := r.tree(page)
	if !ok {
		return missing()
	}
	n := findElement(root, *a.Element)
	if n == nil {
		return missing()
	}
	at := a
	found := locateNode(n, a.Element.Box)
	at.Element = &found
	if ref.Element.Text != "" && found.Text != ref.Element.Text {
		return match(AnchorChanged, at, "text")
	}
	return match(AnchorSame, at)
}

// text finds a quote in the element of the anchor, or else in the body.
func (r *Relocator) text(a Anchor) AnchorMatch {
	page, ok := r.pageOf(a)
	if !ok {
		return missing()
	}
	if r.scripted(page) {
		return pending(a)
	}
	root, ok := r.tree(page)
	if !ok {
		return missing()
	}
	scopes := []*html.Node{bodyOf(root)}
	if a.Element != nil {
		if n := findElement(root, *a.Element); n != nil {
			scopes = []*html.Node{n, bodyOf(root)}
		}
	}
	quote := fold(a.Quote)
	for _, scope := range scopes {
		if scope != nil && strings.Contains(fold(textOf(scope)), quote) {
			return match(AnchorSame, a)
		}
	}
	return missing()
}

// doc finds an anchor in doc.md. A block that is there with other text is
// changed. A quote is there or it is not.
func (r *Relocator) doc(a Anchor, origin *Relocator) AnchorMatch {
	src, ok := r.read(r.entry)
	if !ok {
		return missing()
	}
	start, end, found := a.Find(src)
	if !found {
		return missing()
	}
	if old, had := origin.read(origin.entry); had && a.Quote == "" {
		if s, e, ok := a.Find(old); ok && !bytes.Equal(src[start:end], old[s:e]) {
			return match(AnchorChanged, a, "text")
		}
	}
	return match(AnchorSame, a)
}

// findElement gives the element of the body that e points at, or nil. The
// order is data-oid (one element only), id, path (the tag must agree), then
// the text excerpt (one element of that tag with that text).
func findElement(root *html.Node, e ElementAnchor) *html.Node {
	body := bodyOf(root)
	if body == nil {
		return nil
	}
	var hit *html.Node
	by := func(keep func(*html.Node) bool) int {
		count := 0
		each(body, func(n *html.Node) {
			if keep(n) {
				if count == 0 {
					hit = n
				}
				count++
			}
		})
		return count
	}
	if e.OID != "" && by(func(n *html.Node) bool { return attr(n, "data-oid") == e.OID }) == 1 {
		return hit
	}
	if e.ID != "" && by(func(n *html.Node) bool { return attr(n, "id") == e.ID }) > 0 {
		return hit
	}
	if n := byPath(body, e.Path); n != nil && n.Data == e.Tag {
		return n
	}
	if e.Text != "" && by(func(n *html.Node) bool { return n.Data == e.Tag && textOf(n) == e.Text }) == 1 {
		return hit
	}
	return nil
}

// byPath gives the element at the CSS path p from the children of root. Nil
// when a step does not parse, or names no element.
func byPath(root *html.Node, p string) *html.Node {
	steps, err := parsePath(p)
	if err != nil {
		return nil
	}
	cur := root
	for _, s := range steps {
		var next *html.Node
		k := 0
		for c := cur.FirstChild; c != nil; c = c.NextSibling {
			if c.Type != html.ElementNode || c.Data != s.tag || added(c) {
				continue
			}
			k++
			// A step with no place is the first child of that tag.
			if k == s.nth || (s.nth == 0 && next == nil) {
				next = c
			}
		}
		if next == nil {
			return nil
		}
		cur = next
	}
	return cur
}

type pathStep struct {
	tag string
	nth int
}

var tagRE = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)

// parsePath reads the path of an element: the steps from body, joined by
// " > ". A step is a lower-case tag name, with ":nth-of-type(k)" when the
// parent has more than one child of that tag. A class, an id, an attribute
// or another pseudo-class does not parse.
func parsePath(p string) ([]pathStep, error) {
	if p == "" {
		return nil, fmt.Errorf("the path is empty")
	}
	parts := strings.Split(p, " > ")
	steps := make([]pathStep, 0, len(parts))
	for _, part := range parts {
		s := pathStep{tag: part}
		if tag, nth, ok := strings.Cut(part, ":nth-of-type("); ok {
			k, err := strconv.Atoi(strings.TrimSuffix(nth, ")"))
			if err != nil || k < 1 || !strings.HasSuffix(nth, ")") {
				return nil, fmt.Errorf("bad step %q", part)
			}
			s = pathStep{tag: tag, nth: k}
		}
		if !tagRE.MatchString(s.tag) {
			return nil, fmt.Errorf("bad step %q", part)
		}
		steps = append(steps, s)
	}
	return steps, nil
}

// locateNode gives the anchor of an element as it is in this version: its
// data-oid, its id, its path from body, its tag and its text. Go reads no
// layout, so the box is the one of the older version.
func locateNode(n *html.Node, box *Box) ElementAnchor {
	e := ElementAnchor{OID: attr(n, "data-oid"), ID: attr(n, "id"), Tag: n.Data, Text: excerpt(n), Box: box}
	// The steps go up to the child of body: the parent of body is html.
	var steps []string
	for cur := n; cur.Parent != nil && cur.Parent.Data != "html"; cur = cur.Parent {
		same, k := 0, 0
		for c := cur.Parent.FirstChild; c != nil; c = c.NextSibling {
			if c.Type != html.ElementNode || c.Data != cur.Data || added(c) {
				continue
			}
			same++
			if c == cur {
				k = same
			}
		}
		if same > 1 {
			steps = append(steps, fmt.Sprintf("%s:nth-of-type(%d)", cur.Data, k))
		} else {
			steps = append(steps, cur.Data)
		}
	}
	slices.Reverse(steps)
	e.Path = strings.Join(steps, " > ")
	return e
}

// added reports whether the host adds a node to the page: a script of the
// library, or the layer of the pins. A path skips them.
func added(n *html.Node) bool {
	if n.Data == "t-comment-pins" || n.Data == "t-comment-loupe" {
		return true
	}
	return n.Data == "script" && strings.HasPrefix(attr(n, "src"), "/_t/")
}

// bodyOf gives the body element of a page.
func bodyOf(root *html.Node) *html.Node {
	var body *html.Node
	each(root, func(n *html.Node) {
		if body == nil && n.Data == "body" {
			body = n
		}
	})
	return body
}

// each visits each element under n, in the order of the document.
func each(n *html.Node, fn func(*html.Node)) {
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type == html.ElementNode {
			fn(c)
			each(c, fn)
		}
	}
}

// textOf is the text of an element with its spaces folded.
func textOf(n *html.Node) string {
	var b strings.Builder
	var text func(*html.Node)
	text = func(n *html.Node) {
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			if c.Type == html.TextNode {
				b.WriteString(c.Data)
			} else {
				text(c)
			}
		}
	}
	text(n)
	return fold(b.String())
}

// excerpt is the first 80 characters of the text of an element.
func excerpt(n *html.Node) string {
	s := []rune(textOf(n))
	return string(s[:min(len(s), 80)])
}

// fold replaces each run of spaces by one space, and trims the ends.
func fold(s string) string { return strings.TrimSpace(strings.Join(strings.Fields(s), " ")) }

func attr(n *html.Node, key string) string {
	for _, a := range n.Attr {
		if a.Key == key {
			return a.Val
		}
	}
	return ""
}
