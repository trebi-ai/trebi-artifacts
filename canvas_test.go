package artifacts

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
)

const htmlMIME = "text/html; charset=utf-8"

func TestBoardPage(t *testing.T) {
	t.Parallel()
	const tag = `<script type="module" src="/_t/elements@1/board.js"></script>`
	for _, tc := range []struct{ name, in, want string }{
		{"head", "<!doctype html><html><head><title>A</title></head></html>", "<!doctype html><html><head>" + tag + "<title>A</title></head></html>"},
		{"head with attrs", "<!DOCTYPE html>\n<HEAD lang=en><p>A</p>", "<!DOCTYPE html>\n<HEAD lang=en>" + tag + "<p>A</p>"},
		{"header is not head", "<!doctype html><header>A</header>", "<!doctype html>" + tag + "<header>A</header>"},
		{"doctype only", "<!doctype html>\n<p>A</p>", "<!doctype html>" + tag + "\n<p>A</p>"},
		{"neither", "<p>A</p>", tag + "<p>A</p>"},
	} {
		got := string(boardPage([]byte(tc.in), "1"))
		if got != tc.want || strings.Count(got, tag) != 1 {
			t.Errorf("%s: %q", tc.name, got)
		}
	}
}

func TestParseCanvas(t *testing.T) {
	t.Parallel()
	src, err := os.ReadFile("testdata/canvas/plan.json")
	if err != nil {
		t.Fatal(err)
	}
	var sample struct {
		Boards map[string]json.RawMessage `json:"boards"`
	}
	if err := json.Unmarshal(src, &sample); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{CanvasEntry: "application/json"}
	for p := range sample.Boards {
		files[p] = htmlMIME
	}
	c, errs := ParseCanvas(src, files)
	if len(errs) != 0 {
		t.Fatalf("the Claude sample: %v", errs)
	}
	if c.V != 3 || len(c.Boards) != 12 || len(c.Order) != 12 || len(c.Notes) != 5 || c.Order[0] != "Main.dc.html" {
		t.Fatalf("canvas: v=%d boards=%d order=%v notes=%d", c.V, len(c.Boards), c.Order, len(c.Notes))
	}
	if b := c.Boards["Architecture.dc.html"]; b.X != 1520 || b.W != 1600 || b.H != 1000 || b.Title != "Structure" {
		t.Fatalf("board: %+v", b)
	}
	if n := c.Notes["row2"]; n.Kind != NoteTitle || n.Text != "Core platform" || n.MaxW != 4480 || n.Y != 1200 {
		t.Fatalf("note: %+v", n)
	}

	two := map[string]string{"a.html": htmlMIME, "b.html": htmlMIME, "c.html": htmlMIME, "pic.png": "image/png"}
	board := func(p string, w string) string {
		return fmt.Sprintf(`%q:{"x":0,"y":0,"w":%s,"h":100,"title":"T"}`, p, w)
	}
	many := make([]string, 201)
	for i := range many {
		p := fmt.Sprintf("b%d.html", i)
		two[p] = htmlMIME
		many[i] = board(p, "100")
	}
	cases := []struct {
		name, src, field string
	}{
		{"missing board file", `{"boards":{` + board("gone.html", "100") + `}}`, "canvas.boards.gone.html"},
		{"not HTML", `{"boards":{` + board("pic.png", "100") + `}}`, "canvas.boards.pic.png"},
		{"zero width", `{"boards":{` + board("a.html", "0") + `}}`, "canvas.boards.a.html.w"},
		{"too wide", `{"boards":{` + board("a.html", "20001") + `}}`, "canvas.boards.a.html.w"},
		{"NaN", `{"boards":{` + board("a.html", "NaN") + `}}`, "canvas"},
		{"infinite", `{"boards":{` + board("a.html", "1e999") + `}}`, "canvas.boards.a.html.w"},
		{"text number", `{"boards":{"a.html":{"x":"1","w":10,"h":10}}}`, "canvas.boards.a.html.x"},
		{"text interactive", `{"boards":{"a.html":{"x":0,"y":0,"w":10,"h":10,"is_interactive":"yes"}}}`, "canvas.boards.a.html.is_interactive"},
		{"201 boards", `{"boards":{` + strings.Join(many, ",") + `}}`, "canvas.boards"},
		{"unknown order", `{"boards":{` + board("a.html", "100") + `},"order":["a.html","x.html"]}`, "canvas.order[1]"},
		{"bad note kind", `{"notes":{"n":{"x":0,"y":0,"text":"Hi","kind":"title9"}}}`, "canvas.notes.n.kind"},
		{"not json", `{`, "canvas"},
	}
	for _, tc := range cases {
		_, errs := ParseCanvas([]byte(tc.src), two)
		if len(errs) == 0 || errs[0].Field != tc.field {
			t.Errorf("%s: errors %v, want field %s", tc.name, errs, tc.field)
		}
	}
	notes := make([]string, 501)
	for i := range notes {
		notes[i] = fmt.Sprintf(`"n%d":{"text":"x"}`, i)
	}
	if _, errs := ParseCanvas([]byte(`{"notes":{`+strings.Join(notes, ",")+`}}`), two); len(errs) != 1 || errs[0].Field != "canvas.notes" {
		t.Errorf("501 notes: %v", errs)
	}

	c, errs = ParseCanvas([]byte(`{"boards":{`+board("c.html", "100")+`,`+board("a.html", "100")+`,`+board("b.html", "100")+`},"order":["b.html"],"extra":{"x":1}}`), two)
	if len(errs) != 0 || !slices.Equal(c.Order, []string{"b.html", "a.html", "c.html"}) {
		t.Fatalf("a board missing from order goes at the end: %v %v", c.Order, errs)
	}
	if c, errs = ParseCanvas([]byte(`{}`), two); len(errs) != 0 || len(c.Boards) != 0 {
		t.Fatalf("an empty canvas is valid: %v", errs)
	}
}

func TestBoardPageDC(t *testing.T) {
	t.Parallel()
	const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Spring menu</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc><h1>{{title}}</h1></x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":800,"height":600}}'>
class Component extends DCLogic { renderVals() { return { title: "Menu" }; } }
</script>
</body>
</html>`
	got := string(dcBoardPage([]byte(page), "1"))
	if strings.Contains(got, "support.js") {
		t.Errorf("the tag of the claude.ai runtime stays: %s", got)
	}
	dc := strings.Index(got, `<script type="module" src="/_t/react@1/dc.js"></script>`)
	board := strings.Index(got, `<script type="module" src="/_t/elements@1/board.js"></script>`)
	mapping := strings.Index(got, `<script type="importmap">{"imports":{"react":"/_t/react@1/react.js"`)
	if dc < 0 || board < 0 || mapping < 0 || mapping >= dc || dc >= board {
		t.Fatalf("import map %d, dc.js %d, board.js %d: %s", mapping, dc, board, got)
	}
	if strings.Count(got, "board.js") != 1 || strings.Count(got, "dc.js") != 1 {
		t.Errorf("a script is there twice: %s", got)
	}
	for _, keep := range []string{`<title>Spring menu</title>`, `<x-dc><h1>{{title}}</h1></x-dc>`, "class Component extends DCLogic"} {
		if !strings.Contains(got, keep) {
			t.Errorf("the page lost %q", keep)
		}
	}
	// The tag goes also with other quotes, a path, and attributes in another order.
	for _, tag := range []string{
		`<script src="https://claude.ai/support.js"></script>`,
		`<script defer src='./support.js'></script>`,
		`<SCRIPT SRC="./support.js"></SCRIPT>`,
		`<script src="./support.js"/>`,
	} {
		if out := string(dcBoardPage([]byte("<html><head>"+tag+"</head></html>"), "1")); strings.Contains(out, "support.js") {
			t.Errorf("%s stays: %s", tag, out)
		}
	}
	if strings.Contains(string(boardPage([]byte(page), "1")), "react@1") {
		t.Errorf("a plain board got the reader")
	}
}

func TestParseCanvasDesign(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		CanvasEntry:          "application/json",
		"pages/main.dc.html": htmlMIME,
		"pages/card.dc.html": htmlMIME,
		"pages/b.html":       htmlMIME,
		"pic.png":            "image/png",
	}
	src := `{"v":3,"createdOnFiles":{"v":1,"at":"2026-12-05T12:00:00Z"},"designSystems":[],"title":"Design",
"pages":[{"id":"home","name":"Home"},{"id":"admin","name":"Admin"}],
"launch":{"view":"focused","file":"pages/main.dc.html","page":"home"},
"boards":{
 "pages/main.dc.html":{"x":0,"y":0,"w":1440,"h":1100,"title":"Main","page":"home","expand":"fill","frameless":true,"radius":12.5,"print":"flow","paper":"a4","is_interactive":true,"guides":[],"locked":true},
 "pages/b.html":{"x":0,"y":0,"w":400,"h":300,"page":"admin","guides":[{"x":1}],"locked":false}
},
"order":["pages/main.dc.html","pages/b.html"],
"notes":{
 "t":{"x":0,"y":-200,"text":"Row","kind":"title1","maxW":2000},
 "s":{"x":0,"y":0,"text":"Sticky","kind":"none","fill":"#FEF3A3","w":240,"h":200,"size":28,"bold":true,"italic":true,"color":"red","page":"home"},
 "sec":{"x":-40,"y":-40,"text":"Area","kind":"section","w":2000,"h":1500},
 "r":{"x":10,"y":10,"kind":"rect","w":100,"h":50,"fill":"#11223344","color":"navy"},
 "o":{"x":10,"y":10,"kind":"oval","w":100,"h":50},
 "i":{"x":10,"y":10,"kind":"image","src":"pic.png","w":100,"maxH":50},
 "l":{"x":10,"y":10,"kind":"link","text":"Docs","href":"https://example.com/docs","maxW":300},
 "p":{"x":10,"y":10,"kind":"pen","points":[[0,0],[1,1]]}
}}`
	c, errs := ParseCanvas([]byte(src), files)
	if len(errs) != 0 {
		t.Fatalf("errors: %v", errs)
	}
	if c.V != 3 || len(c.Pages) != 2 || c.Pages[1].ID != "admin" || c.Pages[1].Name != "Admin" {
		t.Errorf("pages: %+v", c.Pages)
	}
	if c.Launch == nil || c.Launch.View != "focused" || c.Launch.File != "pages/main.dc.html" || c.Launch.Page != "home" {
		t.Errorf("launch: %+v", c.Launch)
	}
	b := c.Boards["pages/main.dc.html"]
	if b.Page != "home" || b.Expand != "fill" || !b.Frameless || b.Radius != 12.5 || b.Print != "flow" || b.Paper != "a4" || !b.Interactive || b.Title != "Main" {
		t.Errorf("board: %+v", b)
	}
	if b2 := c.Boards["pages/b.html"]; b2.Page != "admin" || b2.Frameless || b2.Interactive || b2.Expand != "" || b2.Radius != 0 {
		t.Errorf("board 2: %+v", b2)
	}
	n := c.Notes["s"]
	if n.Kind != NoteSticky || n.Fill != "#FEF3A3" || n.W != 240 || n.H != 200 || n.Size != 28 || !n.Bold || !n.Italic || n.Color != "red" || n.Page != "home" {
		t.Errorf("sticky: %+v", n)
	}
	if n := c.Notes["sec"]; n.Kind != NoteSection || n.W != 2000 || n.H != 1500 {
		t.Errorf("section: %+v", n)
	}
	if n := c.Notes["i"]; n.Kind != NoteImage || n.Src != "pic.png" || n.MaxH != 50 {
		t.Errorf("image: %+v", n)
	}
	if n := c.Notes["l"]; n.Kind != NoteLink || n.Href != "https://example.com/docs" {
		t.Errorf("link: %+v", n)
	}
	if len(c.Warnings) != 1 || c.Warnings[0] != "canvas.notes.p: a pen note is not drawn" {
		t.Errorf("warnings: %q", c.Warnings)
	}
	if n := c.Notes["p"]; n.Kind != "pen" {
		t.Errorf("the pen note stays in the doc: %+v", n)
	}

	board := func(extra string) string {
		return `{"x":0,"y":0,"w":100,"h":100` + extra + `}`
	}
	for _, tc := range []struct{ name, src, field string }{
		{"board page unknown", `{"boards":{"pages/b.html":` + board(`,"page":"nope"`) + `}}`, "canvas.boards.pages/b.html.page"},
		{"note page unknown", `{"notes":{"n":{"text":"x","page":"nope"}}}`, "canvas.notes.n.page"},
		{"launch file", `{"launch":{"view":"focused","file":"gone.html"},"boards":{"pages/b.html":` + board("") + `}}`, "canvas.launch.file"},
		{"launch page", `{"launch":{"page":"nope"}}`, "canvas.launch.page"},
		{"launch view", `{"launch":{"view":1}}`, "canvas.launch.view"},
		{"page id twice", `{"pages":[{"id":"a"},{"id":"a","name":"B"}]}`, "canvas.pages[1].id"},
		{"page id empty", `{"pages":[{"name":"A"}]}`, "canvas.pages[0].id"},
		{"page id number", `{"pages":[{"id":3}]}`, "canvas.pages[0].id"},
		{"expand", `{"boards":{"pages/b.html":` + board(`,"expand":"cover"`) + `}}`, "canvas.boards.pages/b.html.expand"},
		{"print", `{"boards":{"pages/b.html":` + board(`,"print":"page"`) + `}}`, "canvas.boards.pages/b.html.print"},
		{"radius negative", `{"boards":{"pages/b.html":` + board(`,"radius":-1`) + `}}`, "canvas.boards.pages/b.html.radius"},
		{"frameless text", `{"boards":{"pages/b.html":` + board(`,"frameless":"yes"`) + `}}`, "canvas.boards.pages/b.html.frameless"},
		{"color", `{"notes":{"n":{"text":"x","fill":"rgba(0,0,0,1)"}}}`, "canvas.notes.n.fill"},
		{"image not in bundle", `{"notes":{"n":{"kind":"image","src":"gone.png"}}}`, "canvas.notes.n.src"},
		{"note width negative", `{"notes":{"n":{"text":"x","w":-5}}}`, "canvas.notes.n.w"},
		{"kind still checked", `{"notes":{"n":{"text":"x","kind":"title9"}}}`, "canvas.notes.n.kind"},
	} {
		_, errs := ParseCanvas([]byte(tc.src), files)
		if len(errs) == 0 || errs[0].Field != tc.field {
			t.Errorf("%s: errors %v, want field %s", tc.name, errs, tc.field)
		}
	}
	many := make([]string, 41)
	for i := range many {
		many[i] = fmt.Sprintf(`{"id":"p%d"}`, i)
	}
	if _, errs := ParseCanvas([]byte(`{"pages":[`+strings.Join(many, ",")+`]}`), files); len(errs) != 1 || errs[0].Field != "canvas.pages" {
		t.Errorf("41 pages: %v", errs)
	}
	// A board with no page shows on each page, and a line note with no kind is a note.
	c, errs = ParseCanvas([]byte(`{"pages":[{"id":"a"},{"id":"b"}],"notes":{"n":{"text":"x"}},"boards":{"pages/b.html":`+board("")+`}}`), files)
	if len(errs) != 0 || c.Notes["n"].Kind != NoteText || c.Boards["pages/b.html"].Page != "" || c.Launch != nil {
		t.Errorf("no page: %v %+v", errs, c)
	}
}
