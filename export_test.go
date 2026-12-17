package artifacts

import (
	"context"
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
