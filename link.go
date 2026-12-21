package artifacts

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/trebi-ai/trebi-artifacts/elements"
)

var (
	// ErrBadCap is a content link that is malformed or has a wrong signature.
	ErrBadCap = errors.New("content link is not valid")
	// ErrCapExpired is a content link that is past its expiry.
	ErrCapExpired = errors.New("content link has expired")
	// ErrCapRevoked is a content link of a share that the owner took back.
	ErrCapRevoked = errors.New("this share link was revoked")
)

// The viewers of a content link. An owner reads and writes; an export makes a
// file; a share reader reads a page that the owner shared; a person of the
// private network opens a page of an app.
const (
	ViewerOwner  = "owner"
	ViewerExport = "export"
	// ViewerNetwork is a person of the private network who opens a page of an app.
	ViewerNetwork = "network"
	// viewerSharePrefix starts the viewer of a share reader; the rest is the id of the share.
	viewerSharePrefix = "share:"
	// viewerNetworkPrefix starts the viewer of a person of the private network; the rest is the login.
	viewerNetworkPrefix = "tailnet:"
)

// ShareViewer gives the viewer of the share id.
func ShareViewer(id string) string { return viewerSharePrefix + id }

// NetworkViewer gives the viewer of the person of the private network with
// this login.
func NetworkViewer(login string) string { return viewerNetworkPrefix + login }

// Share gives the id of the share of a share cap, and whether the cap is one.
func (c Cap) Share() (id string, ok bool) {
	id, ok = strings.CutPrefix(c.Viewer, viewerSharePrefix)
	return id, ok && id != ""
}

// Network gives the login of a cap of the private network, and whether the
// cap is one.
func (c Cap) Network() (login string, ok bool) {
	login, ok = strings.CutPrefix(c.Viewer, viewerNetworkPrefix)
	return login, ok && login != ""
}

// DefaultLinkTTL is how long a content link works.
const DefaultLinkTTL = 12 * time.Hour

const linkKeyBytes = 32

// cdnHosts are the script, style and font hosts that a page may use.
const cdnHosts = "https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://cdn.tailwindcss.com https://fonts.googleapis.com https://fonts.gstatic.com https://code.jquery.com https://cdn.plot.ly"

// Cap is what a content link signs: one version of one artifact, for one
// viewer, until Expires.
type Cap struct {
	ArtifactID string
	N          int
	Viewer     string
	Expires    time.Time
}

type capWire struct {
	A string `json:"a"`
	N int    `json:"n"`
	V string `json:"v,omitempty"`
	X int64  `json:"x"`
}

// Linker signs and checks content links.
type Linker struct {
	key []byte
	now func() time.Time
}

func NewLinker(key []byte) *Linker {
	return &Linker{key: key, now: func() time.Time { return time.Now().UTC() }}
}

// SetNow sets the clock of the linker.
func (l *Linker) SetNow(now func() time.Time) { l.now = now }

// Mint returns the token of c: base64url(json) "." base64url(HMAC-SHA256).
func (l *Linker) Mint(c Cap) string {
	raw, _ := json.Marshal(capWire{A: c.ArtifactID, N: c.N, V: c.Viewer, X: c.Expires.Unix()}) // plain struct
	enc := base64.RawURLEncoding
	return enc.EncodeToString(raw) + "." + enc.EncodeToString(l.sign(raw))
}

// Verify checks the signature and the expiry of token.
func (l *Linker) Verify(token string) (Cap, error) {
	body, sig, ok := strings.Cut(token, ".")
	if !ok {
		return Cap{}, ErrBadCap
	}
	enc := base64.RawURLEncoding
	raw, err := enc.DecodeString(body)
	if err != nil {
		return Cap{}, ErrBadCap
	}
	want, err := enc.DecodeString(sig)
	if err != nil || !hmac.Equal(want, l.sign(raw)) {
		return Cap{}, ErrBadCap
	}
	var w capWire
	if err := json.Unmarshal(raw, &w); err != nil || w.A == "" || w.N < 1 {
		return Cap{}, ErrBadCap
	}
	c := Cap{ArtifactID: w.A, N: w.N, Viewer: w.V, Expires: time.Unix(w.X, 0).UTC()}
	if !l.now().Before(c.Expires) {
		return Cap{}, ErrCapExpired
	}
	return c, nil
}

func (l *Linker) sign(payload []byte) []byte {
	m := hmac.New(sha256.New, l.key)
	m.Write(payload)
	return m.Sum(nil)
}

// LoadLinkKey reads the signing key at path. It creates the file with 32
// random bytes and mode 0600 when it is missing.
func LoadLinkKey(path string) ([]byte, error) {
	if key, err := readLinkKey(path); !errors.Is(err, os.ErrNotExist) {
		return key, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("make link key folder: %w", err)
	}
	key := make([]byte, linkKeyBytes)
	if _, err := rand.Read(key); err != nil {
		return nil, fmt.Errorf("make link key: %w", err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".link.key.*")
	if err != nil {
		return nil, fmt.Errorf("write link key: %w", err)
	}
	defer os.Remove(tmp.Name()) //nolint:errcheck // the temp file may be gone
	if _, err := tmp.Write(key); err != nil {
		_ = tmp.Close()
		return nil, fmt.Errorf("write link key: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return nil, fmt.Errorf("write link key: %w", err)
	}
	// Link fails when another process made the file first. Then read its key.
	if err := os.Link(tmp.Name(), path); err != nil {
		if errors.Is(err, os.ErrExist) {
			return readLinkKey(path)
		}
		return nil, fmt.Errorf("write link key: %w", err)
	}
	return key, nil
}

// Link is a content link that a viewer opens. URL is a path on the daemon.
type Link struct {
	URL       string    `json:"url"`
	HostURL   string    `json:"host_url"`
	Entry     string    `json:"entry"`
	ExpiresAt time.Time `json:"expires_at"`
}

// OpenOpts are the serve-time options of a content link.
type OpenOpts struct {
	// Theme sets the theme of a plain HTML page: "light" or "dark".
	Theme string
	// Live adds live.js to the entry of a plain page: the page keeps its scroll and
	// tells the host page its scroll position.
	Live bool
	// Comment adds live.js to the entry of a plain page: the page then takes the
	// element or the text that the person picks for a comment.
	Comment bool
}

// trebiScriptSrc matches a script tag whose src ends in trebi.js. That
// script sets the theme itself.
var trebiScriptSrc = regexp.MustCompile(`(?i)<script\b[^>]*\bsrc\s*=\s*["']?([^\s"'>]*trebi\.js)["']?`)

// themeHTML adds data-theme to the <html> tag of a plain page. It reports
// false when the page has no <html> tag, names a theme already, or loads
// trebi.js.
func themeHTML(body []byte, theme string) ([]byte, bool) {
	lower := bytes.ToLower(body)
	i := bytes.Index(lower, []byte("<html"))
	if i < 0 {
		return nil, false
	}
	j := bytes.IndexByte(lower[i:], '>')
	if j < 0 {
		return nil, false
	}
	if bytes.Contains(lower[i:i+j], []byte("data-theme")) || trebiScriptSrc.Match(body) {
		return nil, false
	}
	out := make([]byte, 0, len(body)+len(theme)+16)
	out = append(out, body[:i+len("<html")]...)
	out = append(out, ` data-theme="`...)
	out = append(out, theme...)
	out = append(out, '"')
	out = append(out, body[i+len("<html"):]...)
	return out, true
}

// viewerPage is the page of trebi-elements that opens a kind, and the path
// at which the viewer reads the entry.
type viewerPage struct {
	page, entry string
	share       Kind // the type of a share of the kind
	frames      bool // the page shows the files of its link in frames
	popups      bool // a link of the page opens a new tab
}

// A Markdown file opens in the doc viewer, and its share shows as a doc.
//
//nolint:gochecknoglobals // static table, never mutated
var viewers = map[Kind]viewerPage{
	KindDoc:      {page: "doc.html", entry: DocEntry, share: KindDoc, popups: true},
	KindMarkdown: {page: "doc.html", entry: DocEntry, share: KindDoc, popups: true},
	KindCanvas:   {page: "canvas.html", entry: CanvasEntry, share: KindCanvas, frames: true},
}

// defaultViewerMajor is the elements build whose viewer page opens a doc or
// a canvas when the manifest names no major.
const defaultViewerMajor = "1"

// HostOptions are the parts that a host gives to the page host core. Elements
// serves the runtime under /_t/. Builds stores the React build of a version.
// Comments answers the comments capability. Handlers answer the other
// capabilities that a manifest declares. Now is the clock of the links.
type HostOptions struct {
	Elements *elements.Library
	Builds   BuildCache
	Comments Comments
	Handlers map[Capability]Handler
	Now      func() time.Time
	// Reload is the SSE URL of the changes of the folder. The host page listens to it
	// and loads a frame again on each event. Empty means no reload.
	Reload string
	// Allow checks a cap before the host serves its page, its content, or a call
	// of its bridge. Nil allows each cap. A non-nil error refuses the load or the
	// call; ErrCapRevoked answers 410 with the code revoked.
	Allow func(ctx context.Context, c Cap) error
}

// Host serves the pages of the artifacts of a store: the content links, the
// runtime, and the bridge routes.
type Host struct {
	store  Store
	linker *Linker
	opts   HostOptions
}

// NewHost makes a page host over s. key signs the content links; it must be
// 32 bytes.
func NewHost(s Store, key []byte, o HostOptions) (*Host, error) {
	if len(key) != linkKeyBytes {
		return nil, fmt.Errorf("the link key must be %d bytes", linkKeyBytes)
	}
	now := o.Now
	if now == nil {
		now = func() time.Time { return time.Now().UTC() }
	}
	if o.Comments != nil {
		if o.Handlers == nil {
			o.Handlers = map[Capability]Handler{}
		}
		if _, ok := o.Handlers[CapComments]; !ok {
			o.Handlers[CapComments] = commentsHandler{comments: o.Comments}
		}
	}
	return &Host{store: s, linker: &Linker{key: key, now: now}, opts: o}, nil
}

// allow checks a cap with the host, after its signature and its expiry.
func (h *Host) allow(ctx context.Context, c Cap) error {
	if h.opts.Allow == nil {
		return nil
	}
	return h.opts.Allow(ctx, c)
}

// Link makes a content link to version n of id. n 0 is the newest version.
// A zero ttl is DefaultLinkTTL. The URL ends with the entry file when it is
// in a folder, so the relative paths of the page resolve.
func (h *Host) Link(ctx context.Context, id string, n int, viewer string, ttl time.Duration) (Link, error) {
	v, err := h.store.Version(ctx, id, n)
	if err != nil {
		return Link{}, err
	}
	if ttl <= 0 {
		ttl = DefaultLinkTTL
	}
	exp := h.linker.now().Add(ttl).Truncate(time.Second)
	token := h.linker.Mint(Cap{ArtifactID: id, N: v.N, Viewer: viewer, Expires: exp})
	u := linkURL(token, v)
	return Link{URL: u, HostURL: "/h/" + token + "/", Entry: v.Entry, ExpiresAt: exp}, nil
}

// exportTTL is how long a content link of the export viewer works.
const exportTTL = 5 * time.Minute

// ExportURL mints a content link of five minutes for the export viewer and
// gives the URL maker of the files of the version. The maker joins the path
// to the link and adds the query. Errors: the errors of the store.
func (h *Host) ExportURL(ctx context.Context, id string, n int, origin string) (func(path string, query url.Values) string, error) {
	v, err := h.store.Version(ctx, id, n)
	if err != nil {
		return nil, err
	}
	exp := h.linker.now().Add(exportTTL).Truncate(time.Second)
	token := h.linker.Mint(Cap{ArtifactID: id, N: v.N, Viewer: "export", Expires: exp})
	return func(p string, query url.Values) string {
		u := strings.TrimSuffix(origin, "/") + "/a/" + token + "/"
		if p != "" {
			segs := strings.Split(p, "/")
			for i, seg := range segs {
				segs[i] = url.PathEscape(seg)
			}
			u += strings.Join(segs, "/")
		}
		if len(query) > 0 {
			u += "?" + query.Encode()
		}
		return u
	}, nil
}

// linkURL is the path of the page of the content link token: /a/<cap>/,
// plus the entry path when the entry is in a folder and the version has no
// viewer, so the relative paths of the page resolve.
func linkURL(token string, v Version) string {
	u := "/a/" + token + "/"
	// The shell page of a React page and the viewer of a doc or a canvas are at the root.
	if _, isViewer := viewers[v.Kind]; strings.Contains(v.Entry, "/") && !isViewer && !isPage(v) {
		segs := strings.Split(v.Entry, "/")
		for i, seg := range segs {
			segs[i] = url.PathEscape(seg)
		}
		u += strings.Join(segs, "/")
	}
	return u
}

// OpenLink returns one file of the version that token names. An empty path
// is the entry file. A plain HTML page gets the theme of o.
func (h *Host) OpenLink(ctx context.Context, token, path string, o OpenOpts) (io.ReadCloser, File, Cap, error) {
	c, err := h.linker.Verify(token)
	if err != nil {
		return nil, File{}, Cap{}, err
	}
	v, err := h.store.Version(ctx, c.ArtifactID, c.N)
	if err != nil {
		return nil, File{}, Cap{}, err
	}
	rc, f, err := h.openVersion(ctx, v, path, o)
	return rc, f, c, err
}

// openVersion opens one file of version v: a React page, then the viewer of
// a doc or a canvas, then a board page, then a file of the bundle. An empty
// path is the entry file.
func (h *Host) openVersion(ctx context.Context, v Version, path string, o OpenOpts) (io.ReadCloser, File, error) {
	if rc, f, ok, err := h.openPage(ctx, v, path); ok || err != nil {
		return rc, f, err
	}
	if rc, f, ok, err := h.openViewer(ctx, v, path); ok || err != nil {
		return rc, f, err
	}
	if rc, f, ok, err := h.openBoard(ctx, v, path); ok || err != nil {
		return rc, f, err
	}
	if path == "" {
		path = v.Entry
	}
	rc, f, err := h.store.OpenFile(ctx, v.ArtifactID, v.N, path)
	if err != nil {
		return nil, File{}, err
	}
	if (o.Theme != "" || o.Live || o.Comment) && strings.HasPrefix(f.MIME, "text/html") && f.SizeBytes <= maxBoardPage {
		body, err := io.ReadAll(io.LimitReader(rc, maxBoardPage+1))
		_ = rc.Close()
		if err != nil {
			return nil, File{}, err
		}
		if len(body) > maxBoardPage {
			return io.NopCloser(bytes.NewReader(body)), f, nil
		}
		changed := false
		if o.Theme != "" {
			if themed, ok := themeHTML(body, o.Theme); ok {
				body = themed
				changed = true
			}
		}
		if (o.Live || o.Comment) && path == v.Entry {
			script := `<script type="module" src="/_t/elements@` + viewerMajor(v) + `/live.js"></script>`
			body = injectHead(body, []byte(script))
			changed = true
		}
		if changed {
			sum := sha256.Sum256(body)
			f.SHA256, f.SizeBytes = hex.EncodeToString(sum[:]), int64(len(body))
		}
		return io.NopCloser(bytes.NewReader(body)), f, nil
	}
	return rc, f, nil
}

// isPage reports whether version v is a React page that the host builds.
func isPage(v Version) bool {
	return v.Kind == KindApp && IsJSXEntry(v.Entry)
}

// openViewer serves the viewer page of a doc, a Markdown file, or a canvas at the root of its
// link. The viewer reads the entry at a fixed name (doc.md, canvas.json), so
// that name gives the entry when the entry has another path. It reports ok
// false when v has no viewer or p names a bundle file.
func (h *Host) openViewer(ctx context.Context, v Version, p string) (rc io.ReadCloser, f File, ok bool, err error) {
	if p != "" && p != DocEntry && p != CanvasEntry {
		return nil, File{}, false, nil
	}
	vp, ok := viewers[v.Kind]
	if !ok || (p != "" && p != vp.entry) {
		return nil, File{}, false, nil
	}
	if p == vp.entry {
		if v.Entry == vp.entry {
			return nil, File{}, false, nil
		}
		rc, f, err = h.store.OpenFile(ctx, v.ArtifactID, v.N, v.Entry)
		return rc, f, true, err
	}
	major := viewerMajor(v)
	if h.opts.Elements == nil {
		return nil, File{}, true, fmt.Errorf("%w: the viewer of elements %s", ErrNotFound, major)
	}
	body, err := h.opts.Elements.ReadFile("elements@"+major, vp.page)
	if err != nil {
		return nil, File{}, true, fmt.Errorf("%w: the viewer of elements %s", ErrNotFound, major)
	}
	if vp.share == KindDoc {
		if body, err = h.docViewer(ctx, v, body); err != nil {
			return nil, File{}, true, err
		}
	}
	f = File{Path: vp.page, MIME: "text/html; charset=utf-8"}
	f.Frames, f.Popups = vp.frames, vp.popups
	sum := sha256.Sum256(body)
	f.SHA256, f.SizeBytes = hex.EncodeToString(sum[:]), int64(len(body))
	return io.NopCloser(bytes.NewReader(body)), f, true, nil
}

// docViewer gives the doc viewer page of v: the rendered text of the doc in
// the viewer page, the head tags of its preloads, and the theme of its
// report.
func (h *Host) docViewer(ctx context.Context, v Version, page []byte) ([]byte, error) {
	rc, f, err := h.store.OpenFile(ctx, v.ArtifactID, v.N, v.Entry)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rc.Close() }()
	src, err := io.ReadAll(rc)
	if err != nil {
		return nil, err
	}
	var preview []byte
	var blocks []Block
	if f.SizeBytes <= maxDocPreview {
		var errs []FieldError
		if blocks, errs = ParseDoc(src); len(errs) == 0 {
			preview = docPreview(src)
		}
	}
	var head []string
	major := viewerMajor(v)
	if h.opts.Elements != nil {
		if g, ok := h.opts.Elements.Preload("elements@" + major); ok {
			head = docPreloads(blocks, g, major, v.Datasets)
		}
	}
	if v.Manifest != nil && v.Manifest.Report != nil {
		if tag := themeTag(v.Manifest.Report.Theme); tag != "" {
			head = append([]string{tag}, head...)
		}
	}
	return docViewerPage(page, preview, head), nil
}

// maxBoardPage is the largest board page that gets the board script. A
// larger page is served as stored.
const maxBoardPage = 4 << 20

// openBoard serves an HTML file of a canvas with the board script of
// trebi-elements. A Design board (.dc.html) also gets the reader of the pack
// react@1 in place of the runtime of claude.ai. It reports ok false for
// another kind, another file type, or a larger file.
func (h *Host) openBoard(ctx context.Context, v Version, p string) (io.ReadCloser, File, bool, error) {
	if p == "" {
		return nil, File{}, false, nil
	}
	if v.Kind != KindCanvas {
		return nil, File{}, false, nil
	}
	rc, f, err := h.store.OpenFile(ctx, v.ArtifactID, v.N, p)
	if err != nil {
		return nil, File{}, false, err
	}
	defer func() { _ = rc.Close() }()
	if !strings.HasPrefix(f.MIME, "text/html") || f.SizeBytes > maxBoardPage {
		return nil, File{}, false, nil
	}
	raw, err := io.ReadAll(rc)
	if err != nil {
		return nil, File{}, false, err
	}
	body := boardPage(raw, viewerMajor(v))
	if isDCBoard(p) {
		body = dcBoardPage(raw, viewerMajor(v))
	}
	sum := sha256.Sum256(body)
	f.SHA256, f.SizeBytes = hex.EncodeToString(sum[:]), int64(len(body))
	return io.NopCloser(bytes.NewReader(body)), f, true, nil
}

// openPage serves the shell page and the build files of a React page. It
// reports ok false when v is not a React page or p names a bundle file.
func (h *Host) openPage(ctx context.Context, v Version, p string) (rc io.ReadCloser, f File, ok bool, err error) {
	if p != "" && !strings.HasPrefix(p, buildFolder) {
		return nil, File{}, false, nil
	}
	if !isPage(v) {
		return nil, File{}, false, nil
	}
	build, err := h.pageBuild(ctx, v)
	if err != nil {
		return nil, File{}, true, err
	}
	var body []byte
	switch p {
	case "":
		body = NewJSXBuilder(importMapOf(h.opts.Elements)).Page(v.Title, build)
		f = File{Path: v.Entry, MIME: "text/html; charset=utf-8"}
	case buildJS:
		body, f = build.JS, File{Path: p, MIME: "text/javascript"}
	case buildCSS:
		body, f = build.CSS, File{Path: p, MIME: "text/css"}
	}
	if len(body) == 0 {
		return nil, File{}, true, fmt.Errorf("%w: file %s is not in version %d", ErrNotFound, p, v.N)
	}
	sum := sha256.Sum256(body)
	f.SHA256, f.SizeBytes = hex.EncodeToString(sum[:]), int64(len(body))
	return io.NopCloser(bytes.NewReader(body)), f, true, nil
}

// pageBuild reads the build of version v through the build cache.
func (h *Host) pageBuild(ctx context.Context, v Version) (Build, error) {
	if h.opts.Builds == nil {
		return Build{}, fmt.Errorf("%w: the build of version %d", ErrNotFound, v.N)
	}
	b, ok, err := h.opts.Builds.LoadBuild(ctx, v.ArtifactID, v.N)
	if err != nil {
		return Build{}, err
	}
	if !ok {
		return Build{}, fmt.Errorf("%w: the build of version %d", ErrNotFound, v.N)
	}
	return b, nil
}

// importMapOf gives the import map of the React build of the library.
func importMapOf(l *elements.Library) ImportMap {
	if l == nil {
		return ImportMap{}
	}
	raw, err := l.ReadFile("react@1", "importmap.json")
	if err != nil {
		return ImportMap{}
	}
	var m ImportMap
	if json.Unmarshal(raw, &m) != nil {
		return ImportMap{}
	}
	return m
}

// ContentCSP is the policy of a content response. base is
// scheme://host/a/<cap>/, the folder of the page. The runtime folder
// <origin>/_t/ is allowed from the start. An empty base gives a page no
// files of its own: the /v1 routes use it. frames lets the page show the
// files of base in frames: the canvas viewer uses it. A frame keeps the
// sandbox of the page. popups lets a link of the page open a new tab with no
// sandbox: the doc viewer uses it.
func ContentCSP(base string, frames, popups bool) string {
	var runtime string
	if u, err := url.Parse(base); err == nil && u.Host != "" {
		runtime = u.Scheme + "://" + u.Host + "/_t/"
	}
	src := func(first string, rest ...string) string {
		out := []string{first}
		for _, r := range rest {
			if r != "" {
				out = append(out, r)
			}
		}
		return strings.Join(out, " ")
	}
	connect := src(base, runtime)
	if connect == "" {
		connect = "'none'"
	}
	frameSrc := "'none'"
	if frames && base != "" {
		frameSrc = base
	}
	sandbox := "sandbox allow-scripts"
	if popups {
		sandbox += " allow-popups allow-popups-to-escape-sandbox"
	}
	return strings.Join([]string{
		sandbox,
		"default-src 'none'",
		"script-src " + src("'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'", base, runtime, cdnHosts),
		"style-src " + src("'unsafe-inline'", base, runtime, cdnHosts),
		"font-src " + src("data:", base, runtime, cdnHosts),
		"img-src " + src("data: blob:", base),
		"media-src " + src("data: blob:", base),
		"worker-src " + src("blob:", base, runtime),
		"connect-src " + connect,
		"form-action 'none'",
		"base-uri 'none'",
		"frame-src " + frameSrc,
	}, "; ")
}

func readLinkKey(path string) ([]byte, error) {
	key, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(key) != linkKeyBytes {
		return nil, fmt.Errorf("link key %s must be %d bytes", path, linkKeyBytes)
	}
	return key, nil
}

// viewerMajor is the elements major of the viewer page of v.
func viewerMajor(v Version) string {
	if v.Manifest != nil && v.Manifest.Elements != "" {
		return v.Manifest.Elements
	}
	return defaultViewerMajor
}

// isolationHeaders are the headers that keep a page out of the origin of the
// host. They are set before any outcome of a content reply.
func isolationHeaders(w http.ResponseWriter, base string) {
	h := w.Header()
	h.Set("Content-Security-Policy", ContentCSP(base, false, false))
	h.Set("X-Content-Type-Options", "nosniff")
}

// ServeContent serves file path of the content link token. It sets the
// isolation headers first, so an error keeps them. It writes no body on an
// error; the caller maps the error. The query sets the options of a plain
// page: theme, live=1 and comment=1.
func (h *Host) ServeContent(w http.ResponseWriter, r *http.Request, token, path string) error {
	isolationHeaders(w, "")
	host := r.Host
	if host == "" || strings.ContainsAny(host, "; ,'\"") {
		return Invalid("host", "bad host")
	}
	var o OpenOpts
	q := r.URL.Query()
	switch theme := q.Get("theme"); theme {
	case "light", "dark":
		o.Theme = theme
	}
	o.Live = q.Get("live") == "1"
	o.Comment = q.Get("comment") == "1"
	rc, f, c, err := h.OpenLink(r.Context(), token, path, o)
	if err == nil {
		if err = h.allow(r.Context(), c); err != nil {
			_ = rc.Close()
		}
	}
	if err != nil {
		// A sandboxed page sends Origin: null, so an error reply needs the CORS header too.
		w.Header().Set("Access-Control-Allow-Origin", "*")
		return err
	}
	defer func() { _ = rc.Close() }()
	scheme := "http"
	if r.TLS != nil || strings.HasPrefix(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	etag := `"` + f.SHA256 + `"`
	hdr := w.Header()
	hdr.Set("ETag", etag)
	hdr.Set("Content-Security-Policy", ContentCSP(scheme+"://"+host+"/a/"+token+"/", f.Frames, f.Popups))
	hdr.Set("X-Content-Type-Options", "nosniff")
	hdr.Set("Referrer-Policy", "no-referrer")
	// A page runs in an opaque origin, so its script, fetch and font loads send Origin: null.
	hdr.Set("Access-Control-Allow-Origin", "*")
	hdr.Set("Cache-Control", "private, max-age=0, must-revalidate")
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return nil
	}
	hdr.Set("Content-Type", f.MIME)
	hdr.Set("Content-Length", strconv.FormatInt(f.SizeBytes, 10))
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = io.Copy(w, rc) // the client went away
	}
	return nil
}

// Handler is the HTTP handler of the host. It serves /a/<cap>/...,
// /_t/..., POST /bridge, and POST /bridge/confirm. Mount it at the root.
func (h *Host) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/a/", h.serveA)
	mux.HandleFunc("/h/", h.serveH)
	mux.HandleFunc("/_t/", h.serveT)
	mux.HandleFunc("/bridge", h.serveBridge)
	mux.HandleFunc("/bridge/confirm", h.serveBridgeConfirm)
	return mux
}

// serveA serves /a/<cap>/<path>.
func (h *Host) serveA(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/a/")
	token, p, _ := strings.Cut(rest, "/")
	if token == "" {
		isolationHeaders(w, "")
		writeError(w, http.StatusNotFound, "not_found", ErrNotFound.Error())
		return
	}
	if err := h.ServeContent(w, r, token, p); err != nil {
		writeHostError(w, err)
	}
}

// serveT serves the runtime of the elements under /_t/<lib>@<major>/<file>.
// An HTML reply gets the sandbox CSP; each reply gets nosniff.
func (h *Host) serveT(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/_t/")
	key, name, _ := strings.Cut(rest, "/")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if strings.HasSuffix(strings.ToLower(name), ".html") {
		w.Header().Set("Content-Security-Policy", ContentCSP("", false, false))
	}
	if h.opts.Elements == nil {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		writeError(w, http.StatusNotFound, "not_found", ErrNotFound.Error())
		return
	}
	if err := h.opts.Elements.Serve(w, r, key, name); err != nil {
		if errors.Is(err, elements.ErrNotFound) {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			writeError(w, http.StatusNotFound, "not_found", err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "internal", err.Error())
	}
}

// writeHostError maps an error of the host to the /v1 error envelope.
func writeHostError(w http.ResponseWriter, err error) {
	var limit *LimitError
	var inv *InvalidError
	switch {
	case errors.As(err, &inv):
		writeErrDetails(w, http.StatusUnprocessableEntity, "invalid", err.Error(), map[string]any{"fields": inv.Fields})
	case errors.As(err, &limit):
		writeErrDetails(w, http.StatusRequestEntityTooLarge, "too_large", err.Error(), map[string]any{"what": limit.What, "limit": limit.Limit})
	case errors.Is(err, ErrBadCap):
		writeError(w, http.StatusForbidden, "forbidden", err.Error())
	case errors.Is(err, ErrCapExpired):
		writeError(w, http.StatusForbidden, "link_expired", err.Error())
	case errors.Is(err, ErrCapRevoked):
		writeError(w, http.StatusGone, CodeRevoked, err.Error())
	case errors.Is(err, ErrForbidden):
		writeError(w, http.StatusForbidden, "forbidden", err.Error())
	case errors.Is(err, ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", err.Error())
	default:
		writeError(w, http.StatusInternalServerError, "internal", err.Error())
	}
}

// errorBody is the /v1 error envelope.
type errorBody struct {
	Error BridgeError `json:"error"`
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeErrDetails(w, status, code, message, nil)
}

func writeErrDetails(w http.ResponseWriter, status int, code, message string, details any) {
	det := map[string]any{}
	if m, ok := details.(map[string]any); ok {
		det = m
	} else if details != nil {
		raw, err := json.Marshal(details)
		if err == nil {
			var m map[string]any
			if json.Unmarshal(raw, &m) == nil {
				det = m
			}
		}
	}
	writeJSON(w, status, errorBody{Error: BridgeError{Code: code, Message: message, Details: det}})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	raw, err := json.Marshal(v)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(raw)
}
