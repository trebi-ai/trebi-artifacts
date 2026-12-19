package artifacts

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"net/url"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
)

type fakeHeads struct{}

func (fakeHeads) Head(context.Context, string, int) (Table, bool, error) {
	return Table{Cols: []string{"name", "value"}, Right: []bool{false, true}, Rows: [][]string{{"a", "1"}, {"b", "2"}}}, true, nil
}

func TestExportHTML(t *testing.T) {
	t.Parallel()
	// A doc with an image asset gives HTML with a data URI and no script tags.
	files := fstest.MapFS{"assets/logo.svg": &fstest.MapFile{Data: []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"><rect/></svg>")}}
	out, err := Export(context.Background(), ExportSource{Name: "doc", Title: "A doc", Doc: []byte("# T\n\n![logo](assets/logo.svg)\n"), Files: files},
		ExportOptions{Format: ExportHTML})
	if err != nil {
		t.Fatal(err)
	}
	body := string(out.Body)
	if !strings.Contains(body, "data:image/svg+xml;base64,") {
		t.Errorf("no data URI:\n%s", body)
	}
	if strings.Contains(body, "<script") {
		t.Errorf("a script tag in the export:\n%s", body)
	}
	if out.MIME != "text/html; charset=utf-8" || out.Name != "doc.html" {
		t.Errorf("file = %+v", out)
	}
	// A nil StaticBlocks gives the data table.
	doc := []byte("# T\n\n```t-chart #c\n{\"data\":\"sales\",\"mark\":\"bar\"}\n```\n")
	out, err = Export(context.Background(), ExportSource{Name: "doc", Title: "A doc", Doc: doc, Files: files},
		ExportOptions{Format: ExportHTML, Heads: fakeHeads{}})
	if err != nil {
		t.Fatal(err)
	}
	body = string(out.Body)
	if !strings.Contains(body, "<table") || !strings.Contains(body, "<td>a</td>") {
		t.Errorf("no data table:\n%s", body)
	}
	// An unknown format and too many images are errors.
	if _, err := Export(context.Background(), ExportSource{Doc: doc}, ExportOptions{Format: "pdf"}); err == nil {
		t.Error("an unknown format must fail")
	}
	images := map[string]BlockImage{}
	for i := 0; i < 201; i++ {
		images[strings.Repeat("a", i%5+1)+string(rune('0'+i%10))+strings.Repeat("z", i/10)] = BlockImage{}
	}
	if _, err := Export(context.Background(), ExportSource{Doc: doc}, ExportOptions{Format: ExportHTML, Images: images}); err == nil {
		t.Error("more than 200 images must fail")
	}
}

func TestExportMarkdownAndDocx(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{"assets/logo.svg": &fstest.MapFile{Data: []byte("<svg/>")}}
	doc := []byte("# T\n\n![logo](assets/logo.svg)\n")
	// No linked assets: a plain md.
	out, err := Export(context.Background(), ExportSource{Name: "d", Doc: []byte("# T\n"), Files: files}, ExportOptions{Format: ExportMarkdown})
	if err != nil || out.MIME != mdMIME || out.Name != "d.md" {
		t.Fatalf("md = %+v, %v", out, err)
	}
	// With assets: a zip.
	out, err = Export(context.Background(), ExportSource{Name: "d", Doc: doc, Files: files}, ExportOptions{Format: ExportMarkdown})
	if err != nil || out.MIME != "application/zip" || out.Name != "d.zip" {
		t.Fatalf("zip = %+v, %v", out, err)
	}
	// A docx of a doc with a table.
	out, err = Export(context.Background(), ExportSource{Name: "d", Doc: []byte("# T\n\n```t-chart #c\n{\"data\":\"sales\"}\n```\n"), Files: files},
		ExportOptions{Format: ExportDocx, Heads: fakeHeads{}})
	if err != nil || out.MIME != mimeDocx || out.Name != "d.docx" {
		t.Fatalf("docx = %+v, %v", out, err)
	}
}

// fakeRenderer records the URLs and the options of each render.
type fakeRenderer struct {
	pdfs []string
	pngs []shot
}

type shot struct {
	url string
	o   ShotOptions
}

func (f *fakeRenderer) PDF(_ context.Context, url string, _ PrintOptions) ([]byte, error) {
	f.pdfs = append(f.pdfs, url)
	return []byte("%PDF-fake"), nil
}

func (f *fakeRenderer) PNG(_ context.Context, url string, o ShotOptions) ([]byte, error) {
	f.pngs = append(f.pngs, shot{url, o})
	return []byte("PNG-fake"), nil
}

func exportURL(path string, query url.Values) string {
	u := "http://x/a/t/" + path
	if len(query) > 0 {
		u += "?" + query.Encode()
	}
	return u
}

func TestFormatsOf(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		rep  Report
		want []ExportFormat
	}{
		{"page", Report{Kind: KindHTML, Entry: "index.html", Tier: TierA}, []ExportFormat{ExportPDF, ExportPNG, ExportHTML}},
		{"doc", Report{Kind: KindDoc, Entry: "doc.md", Tier: TierB}, []ExportFormat{ExportPDF, ExportDocx, ExportMarkdown, ExportHTML}},
		{"markdown", Report{Kind: KindMarkdown, Entry: "a.md", Tier: TierA}, []ExportFormat{ExportPDF, ExportDocx, ExportMarkdown, ExportHTML}},
		{"canvas", Report{Kind: KindCanvas, Entry: CanvasEntry, Tier: TierB}, []ExportFormat{ExportPDF, ExportPNG, ExportHTML}},
		{"page with db", Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Capabilities: []Capability{CapData}}, []ExportFormat{ExportPDF, ExportPNG}},
		{"claude page", Report{Kind: KindHTML, Entry: "index.html", Tier: TierC, Uses: []string{"claude.use"}}, []ExportFormat{ExportPDF, ExportPNG}},
		{"email", Report{Kind: KindEmail, Entry: "m.eml"}, nil},
		{"json", Report{Kind: KindJSON, Entry: "data.json"}, nil},
		{"table", Report{Kind: KindTable, Entry: "t.csv"}, nil},
	}
	for _, c := range cases {
		if got := FormatsOf(c.rep); !slices.Equal(got, c.want) {
			t.Errorf("%s: FormatsOf = %v, want %v", c.name, got, c.want)
		}
	}
}

func TestExportBundleRefusesFormat(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{"doc.md": &fstest.MapFile{Data: []byte("# T\n")}}
	_, err := ExportBundle(context.Background(), files, BundleExport{Format: ExportPNG, Name: "doc", Renderer: &fakeRenderer{}, URL: exportURL})
	var inv *InvalidError
	if !errors.As(err, &inv) || len(inv.Fields) != 1 || inv.Fields[0].Field != "format" {
		t.Fatalf("err = %v", err)
	}
}

func TestExportBundleNoRenderer(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<!doctype html><p>hi</p>")}}
	_, err := ExportBundle(context.Background(), files, BundleExport{Format: ExportPDF, Name: "page", URL: exportURL})
	if !errors.Is(err, ErrNoRenderer) {
		t.Fatalf("err = %v, want ErrNoRenderer", err)
	}
	_, err = ExportBundle(context.Background(), files, BundleExport{Format: ExportPDF, Name: "page", Renderer: &fakeRenderer{}})
	if !errors.Is(err, ErrNoRenderer) {
		t.Fatalf("err with no URL = %v, want ErrNoRenderer", err)
	}
}

func TestExportBundlePagePDFURL(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<!doctype html><p>hi</p>")}}
	r := &fakeRenderer{}
	out, err := ExportBundle(context.Background(), files, BundleExport{Format: ExportPDF, Name: "page", Renderer: r, URL: exportURL})
	if err != nil {
		t.Fatal(err)
	}
	if out.Name != "page.pdf" || out.MIME != "application/pdf" || string(out.Body) != "%PDF-fake" {
		t.Errorf("file = %+v", out)
	}
	if len(r.pdfs) != 1 {
		t.Fatalf("pdfs = %v", r.pdfs)
	}
	u, err := url.Parse(r.pdfs[0])
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if u.Path != "/a/t/index.html" || q.Get("theme") != "light" || q.Get("print") != "1" {
		t.Errorf("url = %s", r.pdfs[0])
	}
}

func TestExportBundleCanvasPNGZip(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{
		"trebi.json":  {Data: []byte(`{"type":"canvas"}`)},
		"canvas.json": {Data: []byte(`{"v":1,"order":["b.html","a.html"],"boards":{
			"a.html":{"x":0,"y":0,"w":400,"h":300},
			"b.html":{"x":0,"y":0,"w":200,"h":100}}}`)},
		"a.html": {Data: []byte("<!doctype html><p>a</p>")},
		"b.html": {Data: []byte("<!doctype html><p>b</p>")},
	}
	r := &fakeRenderer{}
	out, err := ExportBundle(context.Background(), files, BundleExport{Format: ExportPNG, Name: "canvas", Renderer: r, URL: exportURL})
	if err != nil {
		t.Fatal(err)
	}
	if out.Name != "canvas.zip" || out.MIME != "application/zip" {
		t.Fatalf("file = %+v", out)
	}
	zr, err := zip.NewReader(bytes.NewReader(out.Body), int64(len(out.Body)))
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, f := range zr.File {
		names = append(names, f.Name)
	}
	if strings.Join(names, ",") != "1-b.png,2-a.png" {
		t.Errorf("zip = %v", names)
	}
	if len(r.pngs) != 2 || r.pngs[0].url != "http://x/a/t/b.html" || r.pngs[1].url != "http://x/a/t/a.html" {
		t.Errorf("pngs = %+v", r.pngs)
	}
	if r.pngs[0].o.Width != 200 || r.pngs[0].o.Height != 100 || r.pngs[0].o.Scale != 2 {
		t.Errorf("shot 0 = %+v", r.pngs[0].o)
	}
	// One board gives one PNG.
	r = &fakeRenderer{}
	out, err = ExportBundle(context.Background(), files, BundleExport{Format: ExportPNG, Board: "a.html", Name: "board", Renderer: r, URL: exportURL})
	if err != nil || out.Name != "board.png" || out.MIME != "image/png" || len(r.pngs) != 1 {
		t.Fatalf("one board = %+v, %v, pngs %+v", out, err, r.pngs)
	}
	if r.pngs[0].o.Width != 400 || r.pngs[0].o.Height != 300 {
		t.Errorf("shot = %+v", r.pngs[0].o)
	}
	// A board that is not there is an invalid field.
	_, err = ExportBundle(context.Background(), files, BundleExport{Format: ExportPNG, Board: "no.html", Name: "board", Renderer: &fakeRenderer{}, URL: exportURL})
	var inv *InvalidError
	if !errors.As(err, &inv) || inv.Fields[0].Field != "board" {
		t.Errorf("err = %v", err)
	}
}

func TestExportBundleHTMLOneFile(t *testing.T) {
	t.Parallel()
	page := fstest.MapFS{
		"index.html": {Data: []byte(`<!doctype html><html><head><link rel="stylesheet" href="style.css"></head><body><img src="logo.png"><script type="module" src="app.js"></script></body></html>`)},
		"style.css":  {Data: []byte("body{background:url(bg.png)}")},
		"logo.png":   {Data: []byte("png")},
		"bg.png":     {Data: []byte("png")},
		"app.js":     {Data: []byte("console.log(1)")},
	}
	out, err := ExportBundle(context.Background(), page, BundleExport{Format: ExportHTML, Name: "page"})
	if err != nil {
		t.Fatal(err)
	}
	body := string(out.Body)
	if out.Name != "page.html" || out.MIME != "text/html; charset=utf-8" {
		t.Fatalf("file = %+v", out)
	}
	for _, want := range []string{"<style>body{background:url(data:image/png;base64,", "src=\"data:image/png;base64,", "console.log(1)"} {
		if !strings.Contains(body, want) {
			t.Errorf("no %q in:\n%s", want, body)
		}
	}
	if strings.Contains(body, "style.css") || strings.Contains(body, "logo.png") {
		t.Errorf("a file reference stayed:\n%s", body)
	}
	// A page with a worker cannot be one file: the export is a zip.
	worker := fstest.MapFS{
		"index.html": {Data: []byte(`<!doctype html><html><body><script>new Worker("w.js")</script></body></html>`)},
		"w.js":       {Data: []byte("")},
	}
	out, err = ExportBundle(context.Background(), worker, BundleExport{Format: ExportHTML, Name: "worker"})
	if err != nil || out.Name != "worker.zip" || out.MIME != "application/zip" {
		t.Fatalf("zip = %+v, %v", out, err)
	}
}

func TestExportBundleDocFormats(t *testing.T) {
	t.Parallel()
	files := fstest.MapFS{
		"trebi.json": {Data: []byte(`{"type":"doc","entry":"doc.md"}`)},
		"doc.md":     {Data: []byte("# Plan\n\nDo it.\n")},
	}
	out, err := ExportBundle(context.Background(), files, BundleExport{Format: ExportMarkdown, Name: "plan"})
	if err != nil || out.Name != "plan.md" || string(out.Body) != "# Plan\n\nDo it.\n" {
		t.Fatalf("md = %+v, %v", out, err)
	}
	out, err = ExportBundle(context.Background(), files, BundleExport{Format: ExportHTML, Name: "plan"})
	if err != nil || out.Name != "plan.html" || !bytes.HasPrefix(out.Body, []byte("<!doctype html>")) {
		t.Fatalf("html = %+v, %v", out, err)
	}
}
