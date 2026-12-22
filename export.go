package artifacts

import (
	"archive/zip"
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io/fs"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/trebi-ai/trebi-artifacts/elements"
	"github.com/yuin/goldmark/v2/ast"
	"github.com/yuin/goldmark/v2/extension"
	exast "github.com/yuin/goldmark/v2/extension/ast"
	ghtml "github.com/yuin/goldmark/v2/renderer/html"
	"github.com/yuin/goldmark/v2/text"
)

// ExportFormat is a file format of a doc export.
type ExportFormat string

const (
	ExportMarkdown ExportFormat = "md"
	ExportHTML     ExportFormat = "html"
	ExportDocx     ExportFormat = "docx"
	ExportPDF      ExportFormat = "pdf"
	ExportPNG      ExportFormat = "png"
)

// ExportFile is the result of an export.
type ExportFile struct {
	Name string
	MIME string
	Body []byte
}

// AssetFolder is the folder of the files that a doc can show.
const AssetFolder = "assets/"

// ExportSource is one doc to export: its name, its title, its text, and the
// files that it links.
type ExportSource struct {
	Name  string
	Title string
	Doc   []byte
	Files fs.FS
}

// StaticBlocks gives the static form of the blocks of a mail: a t-card, a
// t-bars, or a row of t-kpi blocks. A false result means that the block has
// no static form.
type StaticBlocks interface {
	StaticBlock(element string, body []byte) (string, bool)
	KPIRow(bodies [][]byte) (string, bool)
}

// Table is the head of one dataset as text: the column names, the numeric
// columns, and the rows.
type Table struct {
	Cols  []string
	Right []bool
	Rows  [][]string
}

// DatasetHeads reads the head of a dataset. A false result means that the
// dataset has no head.
type DatasetHeads interface {
	Head(ctx context.Context, name string, rows int) (Table, bool, error)
}

// ExportOptions is one export. Images holds a picture for each element block
// id that the host made with a snapshot. Static gives the static form of the
// blocks of a mail; a nil Static gives the data table. Heads reads the head
// of a dataset.
type ExportOptions struct {
	Format ExportFormat
	Images map[string]BlockImage
	Static StaticBlocks
	Heads  DatasetHeads
}

const (
	exportTableRows = 20
	maxExportImages = 200
	mimeDocx        = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	mimePDF         = "application/pdf"
	mimePNG         = "image/png"
	mimeZIP         = "application/zip"

	// The sanitizer drops other schemes, so a picture goes in as a link to
	// these hosts first. The names never resolve. The export swaps each one for a data URI.
	blockHost = "https://block.invalid/"
	assetHost = "https://asset.invalid/"
)

// Export writes a doc in one format. md gives doc.md, or a zip with the
// assets that it links. html and docx show each element block as its image,
// or as a table of its dataset when it has no image.
func Export(ctx context.Context, src ExportSource, o ExportOptions) (ExportFile, error) {
	if !slices.Contains([]ExportFormat{ExportMarkdown, ExportHTML, ExportDocx}, o.Format) {
		return ExportFile{}, invalid("format", "must be md, html, or docx")
	}
	if len(o.Images) > maxExportImages {
		return ExportFile{}, invalid("images", "has more than %d pictures", maxExportImages)
	}
	x := exporter{ctx: ctx, src: src, o: o}
	switch o.Format {
	case ExportMarkdown:
		return x.markdown()
	case ExportHTML:
		return x.html()
	}
	return x.docx()
}

// exporter holds one export.
type exporter struct {
	ctx context.Context
	src ExportSource
	o   ExportOptions
}

func (x exporter) markdown() (ExportFile, error) {
	linked, err := x.linkedAssets()
	if err != nil {
		return ExportFile{}, err
	}
	if len(linked) == 0 {
		return ExportFile{Name: x.src.Name + ".md", MIME: mdMIME, Body: x.src.Doc}, nil
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	put := func(name string, data []byte) error {
		w, err := zw.Create(name)
		if err == nil {
			_, err = w.Write(data)
		}
		return err
	}
	if err := put(DocEntry, x.src.Doc); err != nil {
		return ExportFile{}, err
	}
	for _, p := range linked {
		data, _, err := x.asset(p)
		if err == nil {
			err = put(p, data)
		}
		if err != nil {
			return ExportFile{}, err
		}
	}
	if err := zw.Close(); err != nil {
		return ExportFile{}, err
	}
	return ExportFile{Name: x.src.Name + ".zip", MIME: "application/zip", Body: buf.Bytes()}, nil
}

// linkedAssets lists the files of assets/ that the doc links and that exist.
func (x exporter) linkedAssets() ([]string, error) {
	var paths []string
	err := ast.Walk(docParser.Parse(x.src.Doc), func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		var dest string
		switch t := n.(type) {
		case *ast.Image:
			dest = t.Destination.Value(x.src.Doc)
		case *ast.Link:
			dest = t.Destination.Value(x.src.Doc)
		default:
			return ast.WalkContinue, nil
		}
		if p, ok := assetPath(dest); ok && !slices.Contains(paths, p) {
			if _, _, err := x.asset(p); err == nil {
				paths = append(paths, p)
			}
		}
		return ast.WalkContinue, nil
	})
	return paths, err
}

func (x exporter) html() (ExportFile, error) {
	root, statics := x.tree(true)
	swaps := map[string]string{}
	if err := x.pointAssets(root, swaps); err != nil {
		return ExportFile{}, err
	}
	var raw bytes.Buffer
	if err := ghtml.New(ghtml.WithExtensions(extension.GFMHTMLRenderer)).Render(&raw, x.src.Doc, root); err != nil {
		return ExportFile{}, fmt.Errorf("render doc: %w", err)
	}
	body := sanitizeHTML(raw.String())
	for id, img := range x.o.Images {
		uri := ""
		switch {
		case len(img.PNG) > 0:
			uri = "data:image/png;base64," + base64.StdEncoding.EncodeToString(img.PNG)
		case img.SVG != "":
			uri = "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(img.SVG))
		default:
			continue
		}
		swaps[blockHost+id] = uri
	}
	for from, to := range swaps {
		body = strings.ReplaceAll(body, `src="`+html.EscapeString(from)+`"`, `src="`+to+`"`)
	}
	// The sanitizer drops the styles of the static blocks, so they go in after it.
	for mark, block := range statics {
		body = strings.Replace(body, "<p>"+mark+"</p>", `<div class="t-static">`+block+`</div>`, 1)
	}
	page := "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<title>" + html.EscapeString(x.src.Title) + "</title>\n" +
		"<style>" + exportCSS + "</style>\n</head>\n<body>\n<main>\n" + body + "</main>\n</body>\n</html>\n"
	return ExportFile{Name: x.src.Name + ".html", MIME: "text/html; charset=utf-8", Body: []byte(page)}, nil
}

const exportCSS = `body{margin:0;font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1f2328}` +
	`main{max-width:820px;margin:0 auto;padding:32px 24px}img{max-width:100%;height:auto}` +
	`table{border-collapse:collapse}th,td{border:1px solid #d8dee4;padding:4px 10px}pre,code{background:#f1f3f5;border-radius:4px}` +
	`pre{padding:12px;overflow:auto}code{padding:1px 4px}pre code{padding:0}blockquote{margin-left:0;padding-left:16px;border-left:3px solid #d8dee4;color:#59636e}` +
	`.t-static td{border:0;padding:0}`

func (x exporter) docx() (ExportFile, error) {
	root, _ := x.tree(false)
	var buf bytes.Buffer
	if err := writeDocx(&buf, root, x.src.Doc, x.o.Images, x.asset); err != nil {
		return ExportFile{}, fmt.Errorf("write docx: %w", err)
	}
	return ExportFile{Name: x.src.Name + ".docx", MIME: mimeDocx, Body: buf.Bytes()}, nil
}

// tree parses the doc and swaps each element block for what a file can show:
// the image of the block, else a table of its dataset, else nothing. The
// picture is an Image node that points at blockHost. For a web page (web), a
// t-card, a t-bars, and a t-kpi with no data get the static form of the mail
// instead (see staticSwaps); statics maps each mark to its HTML.
func (x exporter) tree(web bool) (ast.Node, map[string]string) {
	root := docParser.Parse(x.src.Doc)
	var swaps []nodeSwap
	var st *staticSwaps
	if web {
		st = newStaticSwaps(x.src.Doc, x.o.Static)
	}
	for n := root.FirstChild(); n != nil; n = n.NextSibling() {
		cb, ok := n.(*ast.CodeBlock)
		if !ok {
			continue
		}
		element, id, ok := elementFence(cb, x.src.Doc)
		if !ok {
			continue
		}
		body := cb.Value.Bytes(x.src.Doc)
		if st != nil && st.take(n, element, body, &swaps) {
			continue
		}
		img := x.o.Images[id]
		switch {
		case len(img.PNG) > 0 || (web && img.SVG != ""):
			swaps = append(swaps, nodeSwap{n, picture(blockHost+id, id)})
		case element == "t-chart" || element == "t-table" || (st == nil && (element == cardElement || element == "t-bars" || element == "t-kpi")):
			swaps = append(swaps, nodeSwap{n, x.dataTable(body)})
		default:
			swaps = append(swaps, nodeSwap{n, nil})
		}
	}
	var statics map[string]string
	if st != nil {
		st.flush(&swaps)
		statics = st.html
	}
	for _, sw := range swaps {
		if sw.new == nil {
			root.RemoveChild(sw.old)
		} else {
			root.ReplaceChild(sw.old, sw.new)
		}
	}
	return root, statics
}

// nodeSwap replaces old with new in the doc tree; a nil new removes old.
type nodeSwap struct{ old, new ast.Node }

// staticSwaps gives the t-card, t-bars, and literal t-kpi blocks of a web
// export the static form of the mail. Each gets a paragraph with a mark, and html maps
// the mark to the markup that replaces it after the sanitizer ran. Adjacent
// literal t-kpi blocks share rows of three tiles, as in a mail.
type staticSwaps struct {
	blocks      StaticBlocks
	prefix      string
	html        map[string]string
	kpis        [][]byte
	first, last ast.Node
}

func newStaticSwaps(src []byte, blocks StaticBlocks) *staticSwaps {
	if blocks == nil {
		return nil
	}
	sum := sha256.Sum256(src)
	return &staticSwaps{blocks: blocks, prefix: "trebi-static-" + hex.EncodeToString(sum[:8]) + "-", html: map[string]string{}}
}

// mark stores html and returns the paragraph that stands for it.
func (st *staticSwaps) mark(html string) ast.Node {
	m := st.prefix + strconv.Itoa(len(st.html))
	st.html[m] = html
	p := ast.NewParagraph()
	p.AppendChild(ast.NewText(text.NewSingleLineValueFromString(m, nil)))
	return p
}

// take records the swap of block n when it has a static form.
func (st *staticSwaps) take(n ast.Node, element string, body []byte, swaps *[]nodeSwap) bool {
	switch {
	case element == "t-kpi" && blockDataset(body) == "":
		if _, ok := st.blocks.KPIRow([][]byte{body}); !ok {
			return false
		}
		if st.last != nil && n.PreviousSibling() == st.last {
			*swaps = append(*swaps, nodeSwap{n, nil})
		} else {
			st.flush(swaps)
			st.first = n
		}
		st.kpis, st.last = append(st.kpis, body), n
		return true
	case element == cardElement || element == "t-bars":
		block, ok := st.blocks.StaticBlock(element, body)
		if ok {
			*swaps = append(*swaps, nodeSwap{n, st.mark(block)})
		}
		return ok
	}
	return false
}

// flush swaps the open row of t-kpi blocks for its tiles.
func (st *staticSwaps) flush(swaps *[]nodeSwap) {
	if row, ok := st.blocks.KPIRow(st.kpis); ok {
		*swaps = append(*swaps, nodeSwap{st.first, st.mark(row)})
	}
	st.kpis, st.first, st.last = nil, nil, nil
}

func picture(dest, alt string) ast.Node {
	img := ast.NewImage(text.NewSingleLineValueFromString(dest, nil))
	img.AppendChild(ast.NewText(text.NewSingleLineValueFromString(alt, nil)))
	p := ast.NewParagraph()
	p.AppendChild(img)
	return p
}

// dataTable makes a table of the head of the dataset that the block names.
// It returns nil when the block names none or the dataset has no head.
func (x exporter) dataTable(body []byte) ast.Node {
	h, ok := x.head(blockDataset(body))
	if !ok {
		return nil
	}
	cell := func(v string, align exast.Alignment) ast.Node {
		c := exast.NewTableCell(align)
		c.AppendChild(ast.NewText(text.NewSingleLineValueFromString(v, nil)))
		return c
	}
	t := exast.NewTable()
	head := exast.NewTableHeader()
	aligns := make([]exast.Alignment, len(h.Cols))
	for i, col := range h.Cols {
		aligns[i] = exast.AlignNone
		if h.Right[i] {
			aligns[i] = exast.AlignRight
		}
		head.AppendChild(cell(col, aligns[i]))
	}
	t.AppendChild(head)
	tb := exast.NewTableBody()
	for _, r := range h.Rows {
		row := exast.NewTableRow()
		for i, v := range r {
			row.AppendChild(cell(v, aligns[i]))
		}
		tb.AppendChild(row)
	}
	t.AppendChild(tb)
	return t
}

// head reads the head of dataset name through the dataset heads of the
// export. ok is false for no name and for a dataset with no head.
func (x exporter) head(name string) (Table, bool) {
	if name == "" || x.o.Heads == nil {
		return Table{}, false
	}
	h, _, err := x.o.Heads.Head(x.ctx, name, exportTableRows)
	if err != nil || len(h.Cols) == 0 || len(h.Rows) == 0 {
		return Table{}, false
	}
	return h, true
}

// MailBody is the mail form of the doc text src as version n of a. out is
// the fill of a report, or nil. A report with no data cannot be sent.

// blockDataset reads the dataset name from the JSON body of a block.
func blockDataset(body []byte) string {
	var spec struct {
		Data string `json:"data"`
	}
	_ = json.Unmarshal(body, &spec) // an invalid body has no dataset
	return spec.Data
}

// cardElement is the element of a card block.
const cardElement = "t-card"

// asset reads one file under assets/ of the export source.
func (x exporter) asset(p string) ([]byte, string, error) {
	if _, ok := assetPath(p); !ok {
		return nil, "", ErrNotFound
	}
	if x.src.Files == nil {
		return nil, "", ErrNotFound
	}
	raw, err := fs.ReadFile(x.src.Files, p)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return nil, "", ErrNotFound
		}
		return nil, "", err
	}
	return raw, fileMIME(p, raw), nil
}

// pointAssets sends each image under assets/ to an assetHost link and notes
// the data URI that replaces it after the sanitizer ran. A link that no file
// answers stays as it is.
func (x exporter) pointAssets(root ast.Node, swaps map[string]string) error {
	return ast.Walk(root, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		img, ok := n.(*ast.Image)
		if !entering || !ok {
			return ast.WalkContinue, nil
		}
		p, ok := assetPath(img.Destination.Value(x.src.Doc))
		if !ok {
			return ast.WalkContinue, nil
		}
		data, mime, err := x.asset(p)
		if err != nil {
			if errors.Is(err, ErrNotFound) {
				return ast.WalkContinue, nil
			}
			return ast.WalkStop, err
		}
		link := assetHost + strconv.Itoa(len(swaps))
		swaps[link] = "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)
		img.Destination = text.NewSingleLineValueFromString(link, nil)
		return ast.WalkContinue, nil
	})
}

// assetPath returns the file path of a link into assets/.
func assetPath(dest string) (string, bool) {
	p, err := url.PathUnescape(dest)
	if err != nil || !strings.HasPrefix(p, AssetFolder) || strings.Contains(p, "..") {
		return "", false
	}
	return p, true
}

// PrintOptions are the options of a PDF render.
type PrintOptions struct {
	// Paper is letter, a4, or css. css uses the @page size of the page.
	Paper string
	// Landscape turns the paper.
	Landscape bool
}

// ShotOptions are the options of a PNG render. Clip is the part of the page to
// shoot, in CSS pixels, also beyond the viewport. Nil shoots from the top left
// corner of the viewport.
type ShotOptions struct {
	Width  int
	Height int
	Full   bool
	Scale  float64
	Clip   *Box
}

// Renderer renders a page that a host serves.
type Renderer interface {
	PDF(ctx context.Context, url string, o PrintOptions) ([]byte, error)
	PNG(ctx context.Context, url string, o ShotOptions) ([]byte, error)
}

// ErrNoRenderer says that pdf and png need Chrome or Chromium.
var ErrNoRenderer = errors.New("pdf and png need Chrome or Chromium on this machine")

// BundleExport is one export of a whole bundle. URL gives the absolute URL of
// a file of the served version; a nil URL means that the host serves nothing,
// and pdf and png give ErrNoRenderer. Name is the base of the file name.
type BundleExport struct {
	Format   ExportFormat
	Board    string
	Paper    string
	Name     string
	Title    string
	Elements *elements.Library
	Renderer Renderer
	URL      func(path string, query url.Values) string
	Images   map[string]BlockImage
}

// FormatsOf gives the export formats of a checked bundle, in menu order: a
// doc, a Markdown file or a report give pdf, docx, md and html; a canvas
// gives pdf, png and html; another page gives pdf, png and html. html is left
// out when a portable copy of the page needs a host. email, json and table
// give nil.
func FormatsOf(rep Report) []ExportFormat {
	switch rep.Kind {
	case KindDoc, KindMarkdown:
		return []ExportFormat{ExportPDF, ExportDocx, ExportMarkdown, ExportHTML}
	case KindCanvas:
		return []ExportFormat{ExportPDF, ExportPNG, ExportHTML}
	case KindEmail, KindJSON, KindTable:
		return nil
	}
	if rep.Tier == TierC && !portableRuntime(rep) {
		return []ExportFormat{ExportPDF, ExportPNG}
	}
	return []ExportFormat{ExportPDF, ExportPNG, ExportHTML}
}

// ExportBundle exports a bundle in one format of its kind. The doc formats
// go through Export. pdf and png need a Renderer and a URL: the renderer
// loads the page from the host. html builds a portable copy: one file when
// every part can be inline, else a zip. Errors: *InvalidError for a format or
// a board that the bundle does not have, ErrNoRenderer, and the errors of
// Check, BuildPortable, Export and the renderer.
func ExportBundle(ctx context.Context, fsys fs.FS, o BundleExport) (ExportFile, error) {
	rep, err := Check(ctx, fsys, CheckOptions{Elements: o.Elements})
	if err != nil {
		return ExportFile{}, err
	}
	if !slices.Contains(FormatsOf(rep), o.Format) {
		return ExportFile{}, invalid("format", "%s is not a format of a %s bundle", o.Format, rep.Kind)
	}
	switch o.Format {
	case ExportMarkdown, ExportDocx:
		return exportDocBundle(ctx, fsys, rep, o)
	case ExportHTML:
		if rep.Kind == KindDoc || rep.Kind == KindMarkdown {
			return exportDocBundle(ctx, fsys, rep, o)
		}
		return exportHTMLBundle(ctx, fsys, rep, o)
	}
	if o.Renderer == nil || o.URL == nil {
		return ExportFile{}, ErrNoRenderer
	}
	switch o.Format {
	case ExportPDF:
		return exportPDF(ctx, rep, o)
	case ExportPNG:
		if rep.Kind == KindCanvas {
			return exportCanvasPNG(ctx, fsys, rep, o)
		}
		body, err := o.Renderer.PNG(ctx, o.URL(rep.Entry, pageQuery()), ShotOptions{Width: 1280, Full: true, Scale: 2})
		if err != nil {
			return ExportFile{}, err
		}
		return ExportFile{Name: o.Name + ".png", MIME: mimePNG, Body: body}, nil
	}
	return ExportFile{}, invalid("format", "must be pdf, png, html, md, or docx")
}

// exportPDF renders the viewer of a doc or a canvas, or the entry of a page.
func exportPDF(ctx context.Context, rep Report, o BundleExport) (ExportFile, error) {
	var body []byte
	var err error
	switch rep.Kind {
	case KindCanvas:
		body, err = o.Renderer.PDF(ctx, o.URL("", printQuery()), PrintOptions{Paper: "css"})
	case KindDoc, KindMarkdown:
		body, err = o.Renderer.PDF(ctx, o.URL("", printQuery()), PrintOptions{Paper: o.Paper})
	default:
		body, err = o.Renderer.PDF(ctx, o.URL(rep.Entry, pageQuery()), PrintOptions{Paper: o.Paper})
	}
	if err != nil {
		return ExportFile{}, err
	}
	return ExportFile{Name: o.Name + ".pdf", MIME: mimePDF, Body: body}, nil
}

// exportCanvasPNG shoots each board of a canvas at its size, in order, into a
// zip. Board names one board; then the export is one PNG.
func exportCanvasPNG(ctx context.Context, fsys fs.FS, rep Report, o BundleExport) (ExportFile, error) {
	files, err := readBundle(fsys)
	if err != nil {
		return ExportFile{}, err
	}
	mimes := map[string]string{}
	for p := range files {
		mimes[p] = fileMIME(p, files[p])
	}
	canvas, errs := ParseCanvas(files[rep.Entry], mimes)
	if len(errs) > 0 {
		return ExportFile{}, &InvalidError{Fields: errs}
	}
	if o.Board != "" {
		b, ok := canvas.Boards[o.Board]
		if !ok {
			return ExportFile{}, invalid("board", "%q is not a board of the canvas", o.Board)
		}
		body, err := o.Renderer.PNG(ctx, o.URL(o.Board, nil), ShotOptions{Width: int(b.W), Height: int(b.H), Scale: 2})
		if err != nil {
			return ExportFile{}, err
		}
		return ExportFile{Name: o.Name + ".png", MIME: mimePNG, Body: body}, nil
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for i, p := range canvas.Order {
		b := canvas.Boards[p]
		body, err := o.Renderer.PNG(ctx, o.URL(p, nil), ShotOptions{Width: int(b.W), Height: int(b.H), Scale: 2})
		if err != nil {
			return ExportFile{}, err
		}
		w, err := zw.Create(fmt.Sprintf("%d-%s.png", i+1, strings.TrimSuffix(path.Base(p), path.Ext(p))))
		if err != nil {
			return ExportFile{}, err
		}
		if _, err := w.Write(body); err != nil {
			return ExportFile{}, err
		}
	}
	if err := zw.Close(); err != nil {
		return ExportFile{}, err
	}
	return ExportFile{Name: o.Name + ".zip", MIME: mimeZIP, Body: buf.Bytes()}, nil
}

// exportDocBundle gives the doc formats of a doc, a Markdown file, or a report.
func exportDocBundle(ctx context.Context, fsys fs.FS, rep Report, o BundleExport) (ExportFile, error) {
	src, err := docSource(fsys, rep, o.Name)
	if err != nil {
		return ExportFile{}, err
	}
	return Export(ctx, src, ExportOptions{Format: o.Format, Images: o.Images})
}

// docSource gives the doc of a bundle: the entry file, or the Markdown of a
// report filled with its data file.
func docSource(fsys fs.FS, rep Report, name string) (ExportSource, error) {
	title := strings.TrimSuffix(path.Base(rep.Entry), path.Ext(rep.Entry))
	m, err := manifestOf(fsys)
	if err != nil {
		return ExportSource{}, err
	}
	if m == nil || m.Report == nil {
		doc, err := fs.ReadFile(fsys, rep.Entry)
		return ExportSource{Name: name, Title: title, Doc: doc, Files: fsys}, err
	}
	t, err := LoadReport(fsys, *m.Report)
	if err != nil {
		return ExportSource{}, err
	}
	data, err := reportDataOf(fsys, m.Report.Data)
	if err != nil {
		return ExportSource{}, err
	}
	out, err := t.Render(data, RenderOptions{Field: "data"})
	if err != nil {
		return ExportSource{}, err
	}
	return ExportSource{Name: name, Title: cmp.Or(out.Subject, title), Doc: out.Markdown, Files: fsys}, nil
}

// manifestOf reads trebi.json of a bundle. A missing manifest gives nil.
func manifestOf(fsys fs.FS) (*Manifest, error) {
	raw, err := fs.ReadFile(fsys, ManifestPath)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	m, errs := ParseManifest(raw)
	if len(errs) > 0 {
		return nil, &InvalidError{Fields: errs}
	}
	return m, nil
}

// reportDataOf reads the data file of a report as a JSON object. A missing
// file gives no data.
func reportDataOf(fsys fs.FS, file string) (map[string]any, error) {
	raw, err := fs.ReadFile(fsys, file)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, invalid("data", "is not a JSON object: %s", err)
	}
	return data, nil
}

// exportHTMLBundle makes a portable copy of a page or a canvas: one HTML file
// when every part can be inline, else a zip of the copy.
func exportHTMLBundle(ctx context.Context, fsys fs.FS, rep Report, o BundleExport) (ExportFile, error) {
	dir, err := os.MkdirTemp("", "trebi-export-")
	if err != nil {
		return ExportFile{}, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	site := filepath.Join(dir, "site")
	if _, err := BuildPortable(ctx, fsys, PortableOptions{Out: site, Elements: o.Elements}); err != nil {
		return ExportFile{}, err
	}
	if rep.Kind != KindCanvas {
		body, ok, err := inlinePortable(site, "index.html")
		if err != nil {
			return ExportFile{}, err
		}
		if ok {
			return ExportFile{Name: o.Name + ".html", MIME: "text/html; charset=utf-8", Body: body}, nil
		}
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	err = filepath.WalkDir(site, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(site, p)
		if err != nil {
			return err
		}
		w, err := zw.Create(filepath.ToSlash(rel))
		if err != nil {
			return err
		}
		raw, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		_, err = w.Write(raw)
		return err
	})
	if err != nil {
		return ExportFile{}, err
	}
	if err := zw.Close(); err != nil {
		return ExportFile{}, err
	}
	return ExportFile{Name: o.Name + ".zip", MIME: mimeZIP, Body: buf.Bytes()}, nil
}

// pageQuery is the query of a page for a render: the light theme and the
// print view.
func pageQuery() url.Values {
	return url.Values{"theme": {"light"}, "print": {"1"}}
}

// printQuery is the query of a viewer for a render.
func printQuery() url.Values {
	return url.Values{"print": {"1"}}
}

// maxInlineFile is the largest file that goes into a one-file HTML export.
const maxInlineFile = 8 << 20

var (
	linkTagRE   = regexp.MustCompile(`(?is)<link\b[^>]*>`)
	hrefAttrRE  = regexp.MustCompile(`(?i)\bhref\s*=\s*["']([^"']+)["']`)
	relAttrRE   = regexp.MustCompile(`(?i)\brel\s*=\s*["']?([^"'\s>]+)`)
	scriptTagRE = regexp.MustCompile(`(?is)<script\b([^>]*)>\s*</script>`)
	srcAttrRE   = regexp.MustCompile(`(?i)\bsrc\s*=\s*["']([^"']+)["']`)
	mediaTagRE  = regexp.MustCompile(`(?is)<(img|source|image)\b[^>]*>`)
	importRefRE = regexp.MustCompile(`(?i)(?:from|import)\s*["']([^"']+)["']`)
)

// inlinePortable makes one HTML file of a portable page: stylesheets, images,
// fonts and module scripts go inline. ok is false when a part cannot be
// inline: a worker, WASM, a file over 8 MiB, or a file that the page still
// loads. The caller then makes a zip of the copy.
func inlinePortable(dir, entry string) ([]byte, bool, error) {
	raw, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(entry)))
	if err != nil {
		return nil, false, err
	}
	ok := true
	base := path.Dir(entry)
	read := func(ref string) ([]byte, string, bool) {
		p := portableRef(base, ref)
		if p == "" {
			return nil, "", false
		}
		b, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(p)))
		if err != nil {
			ok = false
			return nil, "", false
		}
		if len(b) > maxInlineFile {
			ok = false
			return nil, "", false
		}
		return b, fileMIME(p, b), true
	}
	dataURI := func(ref string) (string, bool) {
		b, mime, found := read(ref)
		if !found {
			return "", false
		}
		return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(b), true
	}
	// Stylesheets: the link becomes a style tag with its urls inline.
	raw = linkTagRE.ReplaceAllFunc(raw, func(m []byte) []byte {
		rel := relAttrRE.FindSubmatch(m)
		if rel == nil || !strings.Contains(strings.ToLower(string(rel[1])), "stylesheet") {
			return m
		}
		href := hrefAttrRE.FindSubmatch(m)
		if href == nil {
			return m
		}
		css, _, found := read(string(href[1]))
		if !found {
			return m
		}
		css = inlineCSS(css, base, dataURI)
		return append(append([]byte("<style>"), css...), []byte("</style>")...)
	})
	// Module scripts: the source goes between the tags.
	raw = scriptTagRE.ReplaceAllFunc(raw, func(m []byte) []byte {
		src := srcAttrRE.FindSubmatch(m)
		if src == nil {
			return m
		}
		body, _, found := read(string(src[1]))
		if !found {
			return m
		}
		attrs := srcAttrRE.ReplaceAll(m, nil)
		attrs = bytes.TrimSpace(attrs)
		return append(append(append([]byte("<script"), attrs...), '>'), append(body, []byte("</script>")...)...)
	})
	// Images: a data URI.
	raw = mediaTagRE.ReplaceAllFunc(raw, func(m []byte) []byte {
		attr := srcAttrRE
		if bytes.HasPrefix(bytes.ToLower(m), []byte("<image")) {
			attr = hrefAttrRE
		}
		ref := attr.FindSubmatch(m)
		if ref == nil {
			return m
		}
		uri, ok2 := dataURI(string(ref[1]))
		if !ok2 {
			return m
		}
		return attr.ReplaceAllFunc(m, func(a []byte) []byte {
			out := append([]byte(nil), a...)
			return bytes.Replace(out, ref[1], []byte(uri), 1)
		})
	})
	// A part that the page still loads from the copy: not one file.
	for _, re := range []*regexp.Regexp{srcAttrRE, hrefAttrRE, cssURLRE, importRefRE} {
		for _, m := range re.FindAllSubmatch(raw, -1) {
			if p := portableRef(base, string(m[1])); p != "" {
				if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(p))); err == nil {
					ok = false
				}
			}
		}
	}
	lower := bytes.ToLower(raw)
	if bytes.Contains(lower, []byte("new worker(")) || bytes.Contains(lower, []byte("webassembly")) || bytes.Contains(lower, []byte(".wasm")) {
		ok = false
	}
	return raw, ok, nil
}

// inlineCSS replaces each url() of a stylesheet that a file of the copy
// answers with a data URI.
func inlineCSS(css []byte, base string, dataURI func(string) (string, bool)) []byte {
	return cssURLRE.ReplaceAllFunc(css, func(m []byte) []byte {
		ref := cssURLRE.FindSubmatch(m)
		if ref == nil {
			return m
		}
		uri, ok := dataURI(string(ref[1]))
		if !ok {
			return m
		}
		out := append([]byte("url("), []byte(uri)...)
		return append(out, ')')
	})
}

// portableRef gives the path of a file of the copy that ref names, or "" for
// another site, an anchor, or a path out of the copy.
func portableRef(base, ref string) string {
	if ref == "" || strings.HasPrefix(ref, "#") || strings.HasPrefix(ref, "data:") ||
		strings.HasPrefix(ref, "//") || strings.Contains(ref, "://") {
		return ""
	}
	r, err := url.Parse(ref)
	if err != nil {
		return ""
	}
	p := path.Clean(path.Join(base, r.Path))
	if strings.HasPrefix(p, "..") {
		return ""
	}
	return p
}
