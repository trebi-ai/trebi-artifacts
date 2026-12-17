package artifacts

import (
	"archive/zip"
	"bytes"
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
	"slices"
	"strconv"
	"strings"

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
