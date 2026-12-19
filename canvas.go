package artifacts

import (
	"encoding/json"
	"fmt"
	"maps"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// CanvasEntry is the entry file of a canvas when the manifest names none.
const CanvasEntry = "canvas.json"

// Limits of one canvas.
const (
	maxCanvasBoards = 200
	maxCanvasNotes  = 500
	maxCanvasPages  = 40
	maxBoardSide    = 20_000
)

// Note kinds of a canvas. A title1 note is the title of a row of boards.
const (
	NoteTitle   = "title1"
	NoteText    = "note"
	NoteSticky  = "none"
	NoteSection = "section"
	NoteRect    = "rect"
	NoteOval    = "oval"
	NoteImage   = "image"
	NoteLink    = "link"
)

// drawnNotes are the note kinds that the canvas viewer draws.
//
//nolint:gochecknoglobals // static table, never mutated
var drawnNotes = map[string]bool{
	NoteTitle: true, NoteText: true, NoteSticky: true, NoteSection: true,
	NoteRect: true, NoteOval: true, NoteImage: true, NoteLink: true,
}

// skippedNotes are the note kinds of a drawing. A reader ignores them, with a warning.
//
//nolint:gochecknoglobals // static table, never mutated
var skippedNotes = map[string]bool{"pen": true, "line": true, "arrow": true}

// Canvas is the parsed canvas.json of a canvas: artboards on one surface,
// with notes between them. It has the shape of the Claude canvas file, and
// unknown keys stay unused. Order lists every board.
type Canvas struct {
	V      int              `json:"v"`
	Title  string           `json:"title"`
	Pages  []CanvasPage     `json:"pages,omitempty"`
	Launch *Launch          `json:"launch,omitempty"`
	Boards map[string]Board `json:"boards"`
	Order  []string         `json:"order"`
	Notes  map[string]Note  `json:"notes"`
	// Warnings name the notes that a reader does not draw. They are not errors.
	Warnings []string `json:"-"`
}

// CanvasPage is one page of a Design canvas. The name is not Page: that is
// the page of a bridge call.
type CanvasPage struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Launch is what a Design canvas shows first: the canvas or one board in
// focus, on a page.
type Launch struct {
	View string `json:"view"`
	File string `json:"file"`
	Page string `json:"page"`
}

// Board is one artboard: an HTML file of the bundle at X, Y with size W, H.
// Page names a page of the canvas. Expand is "fill" when the board fills the
// stage of Play. Frameless and Radius change the frame of the board. Print
// and Paper go to the print view. Interactive is true when the board has
// working controls: the viewer marks it.
type Board struct {
	X           float64 `json:"x"`
	Y           float64 `json:"y"`
	W           float64 `json:"w"`
	H           float64 `json:"h"`
	Title       string  `json:"title"`
	Page        string  `json:"page,omitempty"`
	Expand      string  `json:"expand,omitempty"`
	Frameless   bool    `json:"frameless,omitempty"`
	Radius      float64 `json:"radius,omitempty"`
	Print       string  `json:"print,omitempty"`
	Paper       string  `json:"paper,omitempty"`
	Interactive bool    `json:"is_interactive,omitempty"`
}

// Note is a text on the surface: a row title, a plain note, a sticky note, a
// section, a shape, a picture or a link card.
type Note struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Text   string  `json:"text"`
	Kind   string  `json:"kind"`
	MaxW   float64 `json:"maxW"`
	W      float64 `json:"w,omitempty"`
	H      float64 `json:"h,omitempty"`
	Page   string  `json:"page,omitempty"`
	Size   float64 `json:"size,omitempty"`
	Bold   bool    `json:"bold,omitempty"`
	Italic bool    `json:"italic,omitempty"`
	Color  string  `json:"color,omitempty"`
	Fill   string  `json:"fill,omitempty"`
	MaxH   float64 `json:"maxH,omitempty"`
	Src    string  `json:"src,omitempty"`
	Href   string  `json:"href,omitempty"`
}

// canvasWire reads the numbers as text, so that each bad number gets its own error.
type canvasWire struct {
	V      json.Number                           `json:"v"`
	Title  string                                `json:"title"`
	Pages  []map[string]json.RawMessage          `json:"pages"`
	Launch map[string]json.RawMessage            `json:"launch"`
	Boards map[string]map[string]json.RawMessage `json:"boards"`
	Order  []string                              `json:"order"`
	Notes  map[string]map[string]json.RawMessage `json:"notes"`
}

// ParseCanvas reads and checks a canvas.json. files maps each path of the
// bundle to its MIME type. A board must be an HTML file of the bundle. A
// board that order does not list goes at the end, in path order.
func ParseCanvas(src []byte, files map[string]string) (Canvas, []FieldError) {
	var w canvasWire
	if err := json.Unmarshal(src, &w); err != nil {
		return Canvas{}, []FieldError{{Field: "canvas", Message: "is not valid: " + err.Error()}}
	}
	c := Canvas{Title: w.Title, Boards: map[string]Board{}, Notes: map[string]Note{}}
	var errs []FieldError
	if w.V != "" {
		v, err := strconv.Atoi(string(w.V))
		if err != nil {
			errs = append(errs, FieldError{Field: "canvas.v", Message: "must be a whole number"})
		}
		c.V = v
	}
	if len(w.Boards) > maxCanvasBoards {
		errs = append(errs, FieldError{Field: "canvas.boards", Message: fmt.Sprintf("has %d boards; the limit is %d", len(w.Boards), maxCanvasBoards)})
	}
	if len(w.Notes) > maxCanvasNotes {
		errs = append(errs, FieldError{Field: "canvas.notes", Message: fmt.Sprintf("has %d notes; the limit is %d", len(w.Notes), maxCanvasNotes)})
	}
	if len(w.Pages) > maxCanvasPages {
		errs = append(errs, FieldError{Field: "canvas.pages", Message: fmt.Sprintf("has %d pages; the limit is %d", len(w.Pages), maxCanvasPages)})
	}
	if len(errs) > 0 {
		return Canvas{}, errs
	}
	ids := map[string]bool{}
	for i, raw := range w.Pages {
		field := fmt.Sprintf("canvas.pages[%d]", i)
		var pg CanvasPage
		for key, dst := range map[string]*string{"id": &pg.ID, "name": &pg.Name} {
			if v, ok := raw[key]; ok && json.Unmarshal(v, dst) != nil {
				errs = append(errs, FieldError{Field: field + "." + key, Message: "must be text"})
			}
		}
		switch {
		case pg.ID == "":
			errs = append(errs, FieldError{Field: field + ".id", Message: "must not be empty"})
		case ids[pg.ID]:
			errs = append(errs, FieldError{Field: field + ".id", Message: fmt.Sprintf("%q is listed twice", pg.ID)})
		}
		ids[pg.ID] = true
		c.Pages = append(c.Pages, pg)
	}
	if w.Launch != nil {
		l := &Launch{}
		for key, dst := range map[string]*string{"view": &l.View, "file": &l.File, "page": &l.Page} {
			if v, ok := w.Launch[key]; ok && json.Unmarshal(v, dst) != nil {
				errs = append(errs, FieldError{Field: "canvas.launch." + key, Message: "must be text"})
			}
		}
		c.Launch = l
	}
	for _, p := range slices.Sorted(maps.Keys(w.Boards)) {
		b, berrs := parseBoard("canvas.boards."+p, p, w.Boards[p], files)
		errs = append(errs, berrs...)
		if b.Page != "" && !ids[b.Page] {
			errs = append(errs, FieldError{Field: "canvas.boards." + p + ".page", Message: fmt.Sprintf("%q names no page", b.Page)})
		}
		c.Boards[p] = b
	}
	for _, id := range slices.Sorted(maps.Keys(w.Notes)) {
		field := "canvas.notes." + id
		n, nerrs := parseNote(field, w.Notes[id], files)
		errs = append(errs, nerrs...)
		if n.Page != "" && !ids[n.Page] {
			errs = append(errs, FieldError{Field: field + ".page", Message: fmt.Sprintf("%q names no page", n.Page)})
		}
		if skippedNotes[n.Kind] {
			c.Warnings = append(c.Warnings, FieldError{Field: field, Message: fmt.Sprintf("a %s note is not drawn", n.Kind)}.String())
		}
		c.Notes[id] = n
	}
	if c.Launch != nil {
		if c.Launch.File != "" {
			if _, ok := c.Boards[c.Launch.File]; !ok {
				errs = append(errs, FieldError{Field: "canvas.launch.file", Message: fmt.Sprintf("%q is not a board", c.Launch.File)})
			}
		}
		if c.Launch.Page != "" && !ids[c.Launch.Page] {
			errs = append(errs, FieldError{Field: "canvas.launch.page", Message: fmt.Sprintf("%q names no page", c.Launch.Page)})
		}
	}
	seen := map[string]bool{}
	for i, p := range w.Order {
		switch _, ok := c.Boards[p]; {
		case !ok:
			errs = append(errs, FieldError{Field: fmt.Sprintf("canvas.order[%d]", i), Message: fmt.Sprintf("%q is not a board", p)})
		case seen[p]:
			errs = append(errs, FieldError{Field: fmt.Sprintf("canvas.order[%d]", i), Message: fmt.Sprintf("%q is listed twice", p)})
		default:
			c.Order = append(c.Order, p)
		}
		seen[p] = true
	}
	for _, p := range slices.Sorted(maps.Keys(c.Boards)) {
		if !seen[p] {
			c.Order = append(c.Order, p)
		}
	}
	if len(errs) > 0 {
		return Canvas{}, errs
	}
	return c, nil
}

func parseBoard(field, p string, raw map[string]json.RawMessage, files map[string]string) (Board, []FieldError) {
	var errs []FieldError
	mime, ok := files[p]
	switch {
	case !ok:
		errs = append(errs, FieldError{Field: field, Message: fmt.Sprintf("file %s is not in the bundle", p)})
	case !strings.HasPrefix(mime, "text/html"):
		errs = append(errs, FieldError{Field: field, Message: fmt.Sprintf("file %s must be an HTML file", p)})
	}
	var b Board
	num := func(key string, dst *float64) {
		v, msg := canvasNumber(raw[key])
		if msg != "" {
			errs = append(errs, FieldError{Field: field + "." + key, Message: msg})
		}
		*dst = v
	}
	num("x", &b.X)
	num("y", &b.Y)
	num("w", &b.W)
	num("h", &b.H)
	num("radius", &b.Radius)
	for key, v := range map[string]float64{"w": b.W, "h": b.H} {
		if v <= 0 || v > maxBoardSide {
			errs = append(errs, FieldError{Field: field + "." + key, Message: fmt.Sprintf("must be more than 0 and at most %d", maxBoardSide)})
		}
	}
	if b.Radius < 0 {
		errs = append(errs, FieldError{Field: field + ".radius", Message: "must not be negative"})
	}
	for key, dst := range map[string]*string{"title": &b.Title, "page": &b.Page, "expand": &b.Expand, "print": &b.Print, "paper": &b.Paper} {
		if v, ok := raw[key]; ok && json.Unmarshal(v, dst) != nil {
			errs = append(errs, FieldError{Field: field + "." + key, Message: "must be text"})
		}
	}
	for key, dst := range map[string]*bool{"frameless": &b.Frameless, "is_interactive": &b.Interactive} {
		if v, ok := raw[key]; ok && json.Unmarshal(v, dst) != nil {
			errs = append(errs, FieldError{Field: field + "." + key, Message: "must be true or false"})
		}
	}
	// guides and locked are hints of the editor: they are read and dropped.
	if b.Expand != "" && b.Expand != "fill" {
		errs = append(errs, FieldError{Field: field + ".expand", Message: `must be "fill"`})
	}
	if b.Print != "" && b.Print != "flow" {
		errs = append(errs, FieldError{Field: field + ".print", Message: `must be "flow"`})
	}
	slices.SortFunc(errs, func(a, b FieldError) int { return strings.Compare(a.Field, b.Field) })
	return b, errs
}

func parseNote(field string, raw map[string]json.RawMessage, files map[string]string) (Note, []FieldError) {
	var errs []FieldError
	var n Note
	for key, dst := range map[string]*float64{"x": &n.X, "y": &n.Y, "maxW": &n.MaxW, "w": &n.W, "h": &n.H, "size": &n.Size, "maxH": &n.MaxH} {
		v, msg := canvasNumber(raw[key])
		if msg != "" {
			errs = append(errs, FieldError{Field: field + "." + key, Message: msg})
		}
		*dst = v
	}
	for key, dst := range map[string]*string{"text": &n.Text, "kind": &n.Kind, "page": &n.Page, "color": &n.Color, "fill": &n.Fill, "src": &n.Src, "href": &n.Href} {
		if v, ok := raw[key]; ok && json.Unmarshal(v, dst) != nil {
			errs = append(errs, FieldError{Field: field + "." + key, Message: "must be text"})
		}
	}
	for key, dst := range map[string]*bool{"bold": &n.Bold, "italic": &n.Italic} {
		if v, ok := raw[key]; ok && json.Unmarshal(v, dst) != nil {
			errs = append(errs, FieldError{Field: field + "." + key, Message: "must be true or false"})
		}
	}
	if n.Kind == "" {
		n.Kind = NoteText
	}
	if !drawnNotes[n.Kind] && !skippedNotes[n.Kind] {
		errs = append(errs, FieldError{Field: field + ".kind", Message: fmt.Sprintf("must be %s, %s, %s, %s, %s, %s, %s, %s, pen, line or arrow", NoteTitle, NoteText, NoteSticky, NoteSection, NoteRect, NoteOval, NoteImage, NoteLink)})
	}
	for key, v := range map[string]float64{"maxW": n.MaxW, "w": n.W, "h": n.H, "size": n.Size, "maxH": n.MaxH} {
		if v < 0 {
			errs = append(errs, FieldError{Field: field + "." + key, Message: "must not be negative"})
		}
	}
	for key, v := range map[string]string{"color": n.Color, "fill": n.Fill} {
		if v != "" && !cssColor(v) {
			errs = append(errs, FieldError{Field: field + "." + key, Message: "must be a CSS hex color or a color name"})
		}
	}
	if n.Kind == NoteImage && n.Src != "" {
		if _, ok := files[n.Src]; !ok {
			errs = append(errs, FieldError{Field: field + ".src", Message: fmt.Sprintf("file %s is not in the bundle", n.Src)})
		}
	}
	slices.SortFunc(errs, func(a, b FieldError) int { return strings.Compare(a.Field, b.Field) })
	return n, errs
}

// cssColor is a CSS color that a canvas note may use: a hex color of 3, 4, 6
// or 8 digits, or a color name.
//
//nolint:gochecknoglobals // static regexp, never mutated
var cssColorRE = regexp.MustCompile(`^(#[0-9a-fA-F]{3,4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|[a-zA-Z]+)$`)

func cssColor(s string) bool { return cssColorRE.MatchString(s) }

// canvasNumber reads one finite number. A missing value is 0.
func canvasNumber(raw json.RawMessage) (float64, string) {
	if len(raw) == 0 || string(raw) == "null" {
		return 0, ""
	}
	var n json.Number
	// json.Number also takes a quoted number. A canvas number is never text.
	if raw[0] == '"' || json.Unmarshal(raw, &n) != nil {
		return 0, "must be a number"
	}
	v, err := strconv.ParseFloat(string(n), 64)
	if err != nil || math.IsInf(v, 0) || math.IsNaN(v) {
		return 0, "must be a finite number"
	}
	return v, ""
}

var (
	headTag    = regexp.MustCompile(`(?i)<head(\s[^>]*)?>`)
	doctypeTag = regexp.MustCompile(`(?i)<!doctype[^>]*>`)
)

// boardPage adds the board script of trebi-elements to a board page. The
// script forwards Escape, the arrow keys, and links to other boards to the
// canvas viewer, and posts page.ready.
func boardPage(page []byte, major string) []byte {
	return injectHead(page, []byte(`<script type="module" src="/_t/elements@`+major+`/board.js"></script>`))
}

// dcImportMap is the import map of a Design board: the React core of the pack
// react@1. The reader dc.js bundles React, so a board script needs the map
// only when it imports React by name.
const dcImportMap = `{"imports":{"react":"/_t/react@1/react.js","react/jsx-runtime":"/_t/react@1/jsx-runtime.js","react-dom":"/_t/react@1/react-dom.js","react-dom/client":"/_t/react@1/react-dom-client.js"}}`

// supportScript is the tag that loads the runtime of claude.ai in a Design board.
//
//nolint:gochecknoglobals // static regexp, never mutated
var supportScript = regexp.MustCompile(`(?i)<script\b[^>]*?\bsrc\s*=\s*(?:"[^"]*support\.js"|'[^']*support\.js'|[^\s"'=<>]*support\.js)[^>]*?(?:>\s*</script\s*>|/>)`)

// dcBoardPage adds the reader of Design boards to a .dc.html board page: the
// tag of the runtime of claude.ai goes, and the import map of react@1, dc.js
// and the board script come. The x-dc element stays hidden until the reader
// mounts, so the raw template does not show. Pure.
func dcBoardPage(page []byte, major string) []byte {
	page = supportScript.ReplaceAll(page, nil)
	tags := []byte(`<style>x-dc{display:none}</style><script type="importmap">` + dcImportMap + `</script><script type="module" src="/_t/react@` + major + `/dc.js"></script>` +
		`<script type="module" src="/_t/elements@` + major + `/board.js"></script>`)
	return injectHead(page, tags)
}

// isDCBoard reports whether a board file is a Design board.
func isDCBoard(p string) bool { return strings.HasSuffix(strings.ToLower(p), ".dc.html") }

// injectHead puts tags after the first head tag of page, else after the
// doctype, else at the start, so the page stays in standards mode.
func injectHead(page, tags []byte) []byte {
	at := 0
	if loc := headTag.FindIndex(page); loc != nil {
		at = loc[1]
	} else if loc := doctypeTag.FindIndex(page); loc != nil {
		at = loc[1]
	}
	out := make([]byte, 0, len(page)+len(tags))
	out = append(out, page[:at]...)
	out = append(out, tags...)
	return append(out, page[at:]...)
}
