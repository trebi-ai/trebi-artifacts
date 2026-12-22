package artifacts

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"reflect"
	"testing"
	"testing/fstest"

	"github.com/trebi-ai/trebi-artifacts/contract"
)

// version gives a Relocator of one version of small files.
func version(t *testing.T, files map[string]string) *Relocator {
	t.Helper()
	fsys := fstest.MapFS{}
	for p, body := range files {
		fsys[p] = &fstest.MapFile{Data: []byte(body)}
	}
	r, err := NewRelocator(fsys)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

const shell = "<!doctype html><html><body>"

// page is a bundle of one page.
func page(body string) map[string]string {
	return map[string]string{"index.html": shell + body + "</body></html>"}
}

// canvas is a bundle of a canvas with its boards.
func canvas(boards map[string]string) map[string]string {
	files := map[string]string{"trebi.json": `{"type":"canvas"}`, "canvas.json": `{"boards":{"a.html":{"x":0,"y":0,"w":100,"h":100}},"order":["a.html"]}`}
	for p, body := range boards {
		files[p] = body
	}
	return files
}

func element(oid, id, path, tag, text string) Anchor {
	return Anchor{Element: &ElementAnchor{OID: oid, ID: id, Path: path, Tag: tag, Text: text}}
}

func sameAnchor(t *testing.T, got AnchorMatch, status AnchorStatus, changes ...string) {
	t.Helper()
	if got.Status != status || got.Check != CheckSource || !reflect.DeepEqual(got.Changes, changes) ||
		(got.Anchor == nil) != (status == AnchorMissing) {
		t.Errorf("got %+v, want %s %v", got, status, changes)
	}
}

// TestRelocatorFixtures finds the anchor of each case of contract/anchor in
// its v2, as its want.json says.
func TestRelocatorFixtures(t *testing.T) {
	t.Parallel()
	fsys := contract.FS()
	cases, err := fs.ReadDir(fsys, "anchor")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		t.Run(c.Name(), func(t *testing.T) {
			t.Parallel()
			dir := "anchor/" + c.Name()
			read := func(name string, v any) {
				raw, err := fs.ReadFile(fsys, dir+"/"+name)
				if err != nil {
					t.Fatal(err)
				}
				if err := json.Unmarshal(raw, v); err != nil {
					t.Fatal(err)
				}
			}
			var a Anchor
			var want AnchorMatch
			read("anchor.json", &a)
			read("want.json", &want)
			sub := func(v string) *Relocator {
				tree, err := fs.Sub(fsys, dir+"/"+v)
				if err != nil {
					t.Fatal(err)
				}
				r, err := NewRelocator(tree)
				if err != nil {
					t.Fatal(err)
				}
				return r
			}
			got := sub("v2").Locate(a, sub("v1"), nil)
			// The caller sets the number of its version.
			got.Version = want.Version
			gotJSON, _ := json.Marshal(got)
			wantJSON, _ := json.Marshal(want)
			if !bytes.Equal(gotJSON, wantJSON) {
				t.Fatalf("got %s, want %s", gotJSON, wantJSON)
			}
		})
	}
}

// TestRelocatorFindOrder finds an element by its data-oid, then its id, and a
// data-oid on two elements falls through to the id.
func TestRelocatorFindOrder(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		v2   string
		a    ElementAnchor
		path string
	}{
		{
			name: "data-oid with a changed path",
			v2:   `<main><button data-oid="cta">Go</button></main>`,
			a:    ElementAnchor{OID: "cta", Path: "button", Tag: "button", Text: "Go"},
			path: "main > button",
		},
		{
			name: "a kept id with no data-oid",
			v2:   `<form><button id="signup">Go</button></form>`,
			a:    ElementAnchor{ID: "signup", Path: "main > button", Tag: "button", Text: "Go"},
			path: "form > button",
		},
		{
			name: "a data-oid on two elements",
			v2:   `<button data-oid="x" id="b1">One</button><button data-oid="x" id="b2">Go</button>`,
			a:    ElementAnchor{OID: "x", ID: "b2", Tag: "button", Text: "Go"},
			path: "button:nth-of-type(2)",
		},
	}
	for _, c := range cases {
		a := Anchor{Element: &c.a}
		got := version(t, page(c.v2)).Locate(a, version(t, page("<p>old</p>")), nil)
		sameAnchor(t, got, AnchorSame)
		if got.Anchor == nil || got.Anchor.Element == nil || got.Anchor.Element.Path != c.path {
			t.Errorf("%s: element = %+v, want path %q", c.name, got.Anchor.Element, c.path)
		}
	}
}

// TestRelocatorPathGrammar reads the path of an element, and a path that does
// not parse gives missing for that step.
func TestRelocatorPathGrammar(t *testing.T) {
	t.Parallel()
	for p, ok := range map[string]bool{
		"main > section:nth-of-type(2) > button": true,
		"main.section > button":                  false,
		"main > button[data-oid]":                false,
		"main > button:nth-child(2)":             false,
		"":                                       false,
	} {
		if _, err := parsePath(p); (err == nil) != ok {
			t.Errorf("parsePath(%q) = %v, want ok %v", p, err, ok)
		}
	}
	body := `<main><section><button>One</button></section><section><button>Go</button></section></main>`
	v1, v2 := version(t, page(body)), version(t, page(body))
	good := v2.Locate(element("", "", "main > section:nth-of-type(2) > button", "button", ""), v1, nil)
	sameAnchor(t, good, AnchorSame)
	// A path that does not parse is a step that finds nothing. The tag of the last step must agree.
	sameAnchor(t, v2.Locate(element("", "", "main > section:nth-child(2) > button", "button", ""), v1, nil), AnchorMissing)
	sameAnchor(t, v2.Locate(element("", "", "main > section:nth-of-type(2) > button", "a", ""), v1, nil), AnchorMissing)
}

// TestRelocatorChain tries the locator of an earlier row when the origin is
// missing. The status compares to the text of the origin.
func TestRelocatorChain(t *testing.T) {
	t.Parallel()
	v3 := version(t, page(`<main><button data-oid="cta">Begin</button></main>`))
	v4 := version(t, page(`<footer><button data-oid="cta">Start</button></footer>`))
	v5 := version(t, page(`<footer><button>Start</button></footer>`))
	origin := element("cta", "", "main > button", "button", "Begin")
	// In v4 the data-oid finds the element at a new path, with other text.
	row := v4.Locate(origin, v3, nil)
	sameAnchor(t, row, AnchorChanged, "text")
	// In v5 nothing of the origin is left. The row of v4 gives the path.
	sameAnchor(t, v5.Locate(origin, v3, nil), AnchorMissing)
	got := v5.Locate(origin, v3, row.Anchor)
	// The text of v5 equals the text of the row of v4, but the status compares to the text of the origin.
	sameAnchor(t, got, AnchorChanged, "text")
	if got.Anchor == nil || got.Anchor.Element == nil || got.Anchor.Element.Path != "footer > button" {
		t.Errorf("element = %+v", got.Anchor.Element)
	}
}

func tinyPNG(t *testing.T, w, h int, c color.Color) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, c)
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// TestRelocatorImage compares the picture of a pixel: the same bytes, other
// bytes of the same size, another size, a size that Go cannot read, and a
// picture outside the bundle.
func TestRelocatorImage(t *testing.T) {
	t.Parallel()
	a := Anchor{Point: &ImagePoint{Path: "img/a.png", Natural: Size{W: 2, H: 2}, X: 1, FX: 0.5}}
	with := func(raw []byte) map[string]string {
		return map[string]string{"index.html": shell + `<img src="img/a.png"></body></html>`, "img/a.png": string(raw)}
	}
	first := tinyPNG(t, 2, 2, color.RGBA{R: 200, A: 255})
	cases := []struct {
		name    string
		raw     []byte
		status  AnchorStatus
		changes []string
	}{
		{"the same bytes", first, AnchorSame, nil},
		{"other bytes of the same size", tinyPNG(t, 2, 2, color.RGBA{B: 200, A: 255}), AnchorChanged, []string{"image"}},
		{"another size", tinyPNG(t, 3, 2, color.RGBA{B: 200, A: 255}), AnchorMissing, nil},
		{"a webp, a size that Go cannot read", []byte("RIFF0000WEBPVP8 "), AnchorPending, nil},
	}
	for _, c := range cases {
		got := version(t, with(c.raw)).Locate(a, version(t, with(first)), nil)
		sameAnchor(t, got, c.status, c.changes...)
	}
	// A picture outside the bundle: the page names its address, or not.
	origin := version(t, page(`<img src="https://example.com/hero.png">`))
	outside := Anchor{Point: &ImagePoint{Src: "https://example.com/hero.png", Natural: Size{W: 2, H: 2}}}
	sameAnchor(t, origin.Locate(outside, origin, nil), AnchorSame)
	gone := version(t, page(`<img src="https://example.com/other.png">`))
	sameAnchor(t, gone.Locate(outside, origin, nil), AnchorMissing)
	// A page with a script builds its elements: the browser decides.
	sameAnchor(t, version(t, page(`<img src="https://example.com/hero.png"><script>1</script>`)).Locate(outside, origin, nil), AnchorPending)
}

// TestRelocatorRegion finds the elements under a region, and a region on a
// picture follows the picture.
func TestRelocatorRegion(t *testing.T) {
	t.Parallel()
	under := Anchor{Region: &Box{W: 200, H: 40}, Under: []ElementAnchor{
		{OID: "one", Tag: "button", Text: "One"},
		{OID: "two", Tag: "button", Text: "Two"},
	}}
	v1 := version(t, page(`<button data-oid="one">One</button><button data-oid="two">Two</button>`))
	cases := []struct {
		name    string
		v2      string
		status  AnchorStatus
		changes []string
	}{
		{"all found", `<button data-oid="one">One</button><button data-oid="two">Two</button>`, AnchorSame, nil},
		{"one gone", `<button data-oid="one">One</button>`, AnchorChanged, nil},
		{"a text differs", `<button data-oid="one">One!</button><button data-oid="two">Two</button>`, AnchorChanged, nil},
		{"all gone", `<p>Nothing here</p>`, AnchorMissing, nil},
	}
	for _, c := range cases {
		sameAnchor(t, version(t, page(c.v2)).Locate(under, v1, nil), c.status, c.changes...)
	}
	// A region with no element under it keeps its box while its page is there.
	empty := Anchor{Region: &Box{W: 200, H: 40}}
	sameAnchor(t, version(t, page(`<p>Nothing here</p>`)).Locate(empty, v1, nil), AnchorSame)
	// A region on a picture follows the picture.
	picture := tinyPNG(t, 2, 2, color.RGBA{A: 255})
	onPicture := Anchor{Region: &Box{W: 20, H: 20}, Image: &ImageBox{Path: "img/a.png", Natural: Size{W: 2, H: 2}, Box: Box{W: 1, H: 1}}}
	files := func(raw []byte) map[string]string {
		f := map[string]string{"index.html": shell + `<img src="img/a.png"></body></html>`}
		if raw != nil {
			f["img/a.png"] = string(raw)
		}
		return f
	}
	sameAnchor(t, version(t, files(picture)).Locate(onPicture, version(t, files(picture)), nil), AnchorSame)
	sameAnchor(t, version(t, files(nil)).Locate(onPicture, version(t, files(picture)), nil), AnchorMissing)
}

// TestRelocatorScriptBoard gives pending to an element of a board with a
// script, and same to the anchor of its board.
func TestRelocatorScriptBoard(t *testing.T) {
	t.Parallel()
	// The script was in the board before: its file did not change.
	v1 := version(t, canvas(map[string]string{"a.html": `<button data-oid="cta">Go</button><script>1</script>`}))
	v2 := version(t, canvas(map[string]string{"a.html": `<button data-oid="cta">Go</button><script>1</script>`}))
	on := Anchor{Board: "a.html", Element: &ElementAnchor{OID: "cta", Tag: "button", Text: "Go"}}
	sameAnchor(t, v2.Locate(on, v1, nil), AnchorPending)
	board := Anchor{Board: "a.html"}
	sameAnchor(t, v2.Locate(board, v1, nil), AnchorSame)
	sameAnchor(t, v2.Locate(Anchor{Board: "gone.html"}, v1, nil), AnchorMissing)
}

// TestRelocatorDoc finds a quote and a block of a doc.
func TestRelocatorDoc(t *testing.T) {
	t.Parallel()
	doc := func(text string) map[string]string {
		return map[string]string{"trebi.json": `{"type":"doc"}`, "doc.md": text}
	}
	v1 := version(t, doc("# Plan\n\nRenewals carry the growth.\n\n```t-kpi #k\n{\"value\":\"1\"}\n```\n"))
	cases := []struct {
		name    string
		md      string
		a       Anchor
		status  AnchorStatus
		changes []string
	}{
		{"a moved quote", "# Plan\n\n## Risks\n\nChurn is flat.\n\nRenewals carry the growth.\n\n```t-kpi #k\n{\"value\":\"1\"}\n```\n", Anchor{Quote: "Renewals carry the growth."}, AnchorSame, nil},
		{"an edited quote", "# Plan\n\nRenewals carry the loss.\n\n```t-kpi #k\n{\"value\":\"1\"}\n```\n", Anchor{Quote: "Renewals carry the growth."}, AnchorMissing, nil},
		{"a changed block", "# Plan\n\nRenewals carry the growth.\n\n```t-kpi #k\n{\"value\":\"2\"}\n```\n", Anchor{Block: "k"}, AnchorChanged, []string{"text"}},
		{"the same block", "# Plan\n\nRenewals carry the growth.\n\n```t-kpi #k\n{\"value\":\"1\"}\n```\n", Anchor{Block: "k"}, AnchorSame, nil},
	}
	for _, c := range cases {
		got := version(t, doc(c.md)).Locate(c.a, v1, nil)
		sameAnchor(t, got, c.status, c.changes...)
		if c.status == AnchorMissing && got.Anchor != nil {
			t.Errorf("%s: an anchor for a missing status", c.name)
		}
	}
}
