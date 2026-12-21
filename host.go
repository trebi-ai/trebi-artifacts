package artifacts

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/trebi-ai/trebi-artifacts/contract"
)

// HostPageOptions are the options of the host page of a content link.
type HostPageOptions struct {
	// Bridge is the URL of the bridge route of the host. It may hold {id},
	// which becomes the artifact id. The default is /bridge.
	Bridge string
	// Reload is the URL of the SSE route that sends one event when the
	// artifact changes. Empty means no reload.
	Reload string
	// State is the state of the artifact. The empty value means saved.
	State HostState
	// Of is the number of saved versions of the artifact. 0 means not known.
	Of int
	// Export is the export route of the host. Nil hides the Export control.
	Export *HostExport
	// Share is the share route of the host. Nil hides the Share control.
	Share *HostShare
	// Switch is the address of the other view of the artifact: the live draft
	// from a saved version, the newest saved version from the live draft.
	// Empty hides the Live control. A Timeline hides it too.
	Switch string
	// Timeline is the list of versions of the version picker, newest first,
	// with the count of files that changed since the newest one. Nil keeps the
	// version chip and hides the picker, the pill and Go to latest.
	Timeline *HostTimeline
	// Follow says that the page shows the newest state: the change stream
	// patches the frame. False is a fixed view of one version.
	Follow bool
	// VersionURL is the address of the page of one version. {n} is the number
	// of the version. Empty gives the picker no row for a version.
	VersionURL string
	// LatestURL is the address of the page that follows the newest state.
	// Empty hides Go to latest and the Show button of the pill.
	LatestURL string
	// Snapshot is the route that saves the newest state as a version. The host
	// page POSTs {} to it. Empty makes snapshotNow fail.
	Snapshot string
}

// HostVersion is one saved version in the version picker of the host page.
type HostVersion struct {
	N     int       `json:"n"`
	At    time.Time `json:"at"`
	By    string    `json:"by,omitempty"`
	Label string    `json:"label,omitempty"`
}

// HostTimeline is the list of the saved versions of an artifact, newest first,
// and the count of files of the newest state that differ from the newest
// version. With no version, each file counts.
type HostTimeline struct {
	Versions []HostVersion `json:"versions"`
	Changed  int           `json:"changed"`
}

// Newest gives the number of the newest version, or 0 when there is none.
func (t HostTimeline) Newest() int {
	if len(t.Versions) == 0 {
		return 0
	}
	return t.Versions[0].N
}

// Progress reports that the newest state is not a saved version: files changed
// since the newest version, or there is no version.
func (t HostTimeline) Progress() bool {
	return t.Changed > 0 || len(t.Versions) == 0
}

// HostState is the state of the artifact that a host page shows. It sets the
// mark of the tab, the prefix of the title, and the version chip.
type HostState string

const (
	// HostSaved is a saved version. It is also the state of an empty HostState.
	HostSaved HostState = "saved"
	// HostLive is a live draft: its files change while it is open.
	HostLive HostState = "live"
	// HostWaiting is a new draft that waits for its first edit.
	HostWaiting HostState = "waiting"
)

// HostExport is the export route of the host for one artifact. URL may hold
// {id}, which becomes the artifact id. The host page adds format, and board
// for one board of a canvas.
type HostExport struct {
	URL     string
	Formats []ExportFormat
}

// HostExportConfig is the export route in the config of the host page.
type HostExportConfig struct {
	URL     string         `json:"url"`
	Formats []ExportFormat `json:"formats"`
}

// HostShare is the share route of the host for one artifact. URL may hold
// {id}, which becomes the artifact id. The host page lists the shares with a
// GET on URL, makes one with a POST of {version}, and revokes one with a POST
// on URL/<id>/revoke. Version is the number of the open page: "Only v<n>"
// makes a link of that version. Scopes are the scopes that the host answers.
type HostShare struct {
	URL     string
	Version int
	Scopes  []ShareScope
}

// ShareScope is one scope of a share. A scope that is off shows its reason
// and has no button.
type ShareScope struct {
	Scope     string `json:"scope"`
	Label     string `json:"label"`
	Detail    string `json:"detail,omitempty"`
	Available bool   `json:"available"`
	Reason    string `json:"reason,omitempty"`
}

// HostShareConfig is the share route in the config of the host page.
type HostShareConfig struct {
	URL     string       `json:"url"`
	Version int          `json:"version"`
	Scopes  []ShareScope `json:"scopes"`
}

// HostConfig is the JSON that the host page reads at the marker. V is 1.
// Page is the content link of the page. Cap is its token. Bridge and Reload
// are the routes that the host page may call. Ready is the answer to hello
// of a page with no bridge. Frames and Popups say what the page does in a
// frame; Popups adds the popup flags to the sandbox of the page. State, N,
// and Of make the version chip and the mark of the tab. Icon is a data URL
// that replaces the mark. Export is the export route. Share is the share
// route with its scopes. Switch is the address of the other view. Timeline is
// the list of versions with the count of changed files: it hides the chip and
// the Live control. Follow says that the page follows the newest state.
// VersionURL, LatestURL and Snapshot are the routes of the version picker.
type HostConfig struct {
	V      int               `json:"v"`
	Page   string            `json:"page"`
	Cap    string            `json:"cap"`
	Bridge string            `json:"bridge,omitempty"`
	Ready  *Ready            `json:"ready,omitempty"`
	Title  string            `json:"title"`
	Type   Kind              `json:"type"`
	Frames bool              `json:"frames"`
	Popups bool              `json:"popups"`
	Reload string            `json:"reload,omitempty"`
	State  HostState         `json:"state,omitempty"`
	N      int               `json:"n,omitempty"`
	Of     int               `json:"of,omitempty"`
	Icon   string            `json:"icon,omitempty"`
	Export *HostExportConfig `json:"export,omitempty"`
	Share  *HostShareConfig  `json:"share,omitempty"`
	Switch string            `json:"switch,omitempty"`
	// Timeline is nil for a host that has no version picker.
	Timeline   *HostTimeline `json:"timeline,omitempty"`
	Follow     bool          `json:"follow,omitempty"`
	VersionURL string        `json:"version_url,omitempty"`
	LatestURL  string        `json:"latest_url,omitempty"`
	Snapshot   string        `json:"snapshot,omitempty"`
}

// hostMarker is the place of the config in host.html.
const hostMarker = "<!--trebi:host-->"

// hostCSP is the policy of the host page. The page may run only the scripts
// of the runtime folder, and it may call only the routes of its config.
// origin is scheme://host, with no path. connect lists the routes that the
// page may call, from the root of the origin: the bridge, its confirm route,
// the reload, the export, the share route and the snapshot route. The share
// route also lists its folder with a slash, so that the revoke calls of its
// children pass. The addresses of the version picker are not routes that the
// page calls: the browser goes to them.
func hostCSP(origin string, connect []string, cap string) string {
	srcs := make([]string, 0, len(connect))
	for _, route := range connect {
		if route != "" {
			srcs = append(srcs, origin+route)
		}
	}
	connectSrc := "'none'"
	if len(srcs) > 0 {
		connectSrc = strings.Join(srcs, " ")
	}
	return strings.Join([]string{
		"default-src 'none'",
		"script-src " + origin + "/_t/",
		"style-src " + origin + "/_t/ 'unsafe-inline'",
		"connect-src " + connectSrc,
		"frame-src " + origin + "/a/" + cap + "/",
		"img-src data: " + origin + "/_t/",
		"base-uri 'none'",
		"form-action 'none'",
	}, "; ")
}

// ServeHost writes the host page of the content link token. It verifies the
// cap, reads the version, fills the config, and writes host.html with the
// host CSP. Errors: ErrBadCap, ErrCapExpired, ErrCapRevoked, ErrNotFound, and
// the errors of the store.
func (h *Host) ServeHost(w http.ResponseWriter, r *http.Request, token string, o HostPageOptions) error {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeError(w, http.StatusMethodNotAllowed, "invalid", "the host page answers GET")
		return nil
	}
	c, err := h.linker.Verify(token)
	if err != nil {
		return err
	}
	if err := h.allow(r.Context(), c); err != nil {
		return err
	}
	v, err := h.store.Version(r.Context(), c.ArtifactID, c.N)
	if err != nil {
		return err
	}
	if h.opts.Elements == nil {
		return fmt.Errorf("%w: the host page of the elements", ErrNotFound)
	}
	page, err := h.opts.Elements.ReadFile("elements@"+viewerMajor(v), "host.html")
	if err != nil {
		return fmt.Errorf("%w: the host page of the elements", ErrNotFound)
	}
	bridge := o.Bridge
	if bridge == "" {
		bridge = "/bridge"
	}
	bridge = strings.ReplaceAll(bridge, "{id}", c.ArtifactID)
	kind := v.Kind
	if v.Manifest != nil && v.Manifest.Type != "" {
		kind = v.Manifest.Type
	}
	cfg := HostConfig{
		V:          1,
		Page:       linkURL(token, v),
		Cap:        token,
		Bridge:     bridge,
		Title:      v.Title,
		Type:       kind,
		Frames:     viewers[v.Kind].frames,
		Popups:     viewers[v.Kind].popups,
		Reload:     o.Reload,
		Switch:     o.Switch,
		Timeline:   o.Timeline,
		Follow:     o.Follow,
		VersionURL: o.VersionURL,
		LatestURL:  o.LatestURL,
		Snapshot:   o.Snapshot,
	}
	if o.State == HostLive || o.State == HostWaiting {
		cfg.State = o.State
	}
	cfg.N = c.N
	cfg.Of = o.Of
	var exportURL string
	if o.Export != nil && o.Export.URL != "" && len(o.Export.Formats) > 0 {
		exportURL = strings.ReplaceAll(o.Export.URL, "{id}", c.ArtifactID)
		cfg.Export = &HostExportConfig{URL: exportURL, Formats: o.Export.Formats}
	}
	var shareURL string
	if o.Share != nil && o.Share.URL != "" {
		shareURL = strings.ReplaceAll(o.Share.URL, "{id}", c.ArtifactID)
		cfg.Share = &HostShareConfig{URL: shareURL, Version: o.Share.Version, Scopes: o.Share.Scopes}
	}
	if v.Manifest != nil && v.Manifest.Icon != "" {
		cfg.Icon = h.iconOf(r.Context(), v)
	}
	raw, err := json.Marshal(cfg)
	if err != nil {
		return err
	}
	script := make([]byte, 0, len(raw)+64)
	script = append(script, `<script type="application/json" id="trebi-host">`...)
	script = append(script, escapeJSON(raw)...)
	script = append(script, `</script>`...)
	body := bytes.Replace(page, []byte(hostMarker), script, 1)
	host := r.Host
	if host == "" || strings.ContainsAny(host, "; ,'\"") {
		return Invalid("host", "bad host")
	}
	scheme := "http"
	if r.TLS != nil || strings.HasPrefix(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	hdr := w.Header()
	connect := []string{bridge, bridge + "/confirm", o.Reload, exportURL}
	if shareURL != "" {
		connect = append(connect, shareURL, shareURL+"/")
	}
	connect = append(connect, o.Snapshot)
	hdr.Set("Content-Security-Policy", hostCSP(scheme+"://"+host, connect, token))
	hdr.Set("X-Content-Type-Options", "nosniff")
	hdr.Set("Referrer-Policy", "no-referrer")
	hdr.Set("X-Frame-Options", "DENY")
	hdr.Set("Content-Type", "text/html; charset=utf-8")
	hdr.Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(body) // the client went away
	}
	return nil
}

// HostIcon gives the data URL of the mark of a state, for the tab of a host
// page. An unknown state gives the saved mark.
func HostIcon(s HostState) string {
	state := HostSaved
	if s == HostLive || s == HostWaiting {
		state = s
	}
	raw, err := fs.ReadFile(contract.FS(), "host-icons/"+string(state)+".svg")
	if err != nil {
		return ""
	}
	return "data:image/svg+xml," + url.PathEscape(strings.TrimSpace(string(raw)))
}

// hostIconMax is the most bytes of the icon file of a manifest.
const hostIconMax = 64 * 1024

// iconOf reads the icon file of the version and gives its data URL. A file
// over 64 KiB, a type other than PNG, SVG, ICO, or WebP, or a read error
// gives an empty string: the tab then shows the mark of the state.
func (h *Host) iconOf(ctx context.Context, v Version) string {
	rc, _, err := h.store.OpenFile(ctx, v.ArtifactID, v.N, v.Manifest.Icon)
	if err != nil {
		return ""
	}
	defer rc.Close() //nolint:errcheck // a read-only file
	raw, err := io.ReadAll(io.LimitReader(rc, hostIconMax+1))
	if err != nil || len(raw) > hostIconMax {
		return ""
	}
	mime := iconMIME(raw)
	if mime == "" {
		return ""
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(raw)
}

// iconMIME gives the MIME type of an icon file by its bytes, or "" when the
// file is not a PNG, an SVG, an ICO, or a WebP image.
func iconMIME(raw []byte) string {
	if ct := http.DetectContentType(raw); strings.HasPrefix(ct, "image/png") ||
		strings.HasPrefix(ct, "image/webp") || strings.HasPrefix(ct, "image/x-icon") {
		return strings.TrimSpace(strings.SplitN(ct, ";", 2)[0])
	}
	// An SVG is XML, which the sniffer does not know.
	head := bytes.TrimLeft(raw, " \t\r\n\xef\xbb\xbf")
	if bytes.HasPrefix(head, []byte("<")) && bytes.Contains(raw, []byte("<svg")) {
		return "image/svg+xml"
	}
	return ""
}

// ServeLatest mints a short cap for the newest version of id and redirects
// to its host page. The module does not mount it: the caller mounts it at
// GET /h/id/<id> behind its own auth, so a ticket link stays stable while
// each cap stays short-lived. Errors: the errors of the store.
func (h *Host) ServeLatest(w http.ResponseWriter, r *http.Request, id string, o HostPageOptions) error {
	l, err := h.Link(r.Context(), id, 0, "owner", HostLinkTTL)
	if err != nil {
		return err
	}
	http.Redirect(w, r, l.HostURL, http.StatusSeeOther)
	return nil
}

// HostLinkTTL is how long the cap of a host page link works.
const HostLinkTTL = 5 * time.Minute

// escapeJSON escapes the characters that end a script element or a
// JavaScript string: <, >, &, U+2028, and U+2029.
func escapeJSON(raw []byte) []byte {
	raw = bytes.ReplaceAll(raw, []byte("<"), []byte(`\u003c`))
	raw = bytes.ReplaceAll(raw, []byte(">"), []byte(`\u003e`))
	raw = bytes.ReplaceAll(raw, []byte("&"), []byte(`\u0026`))
	raw = bytes.ReplaceAll(raw, []byte("\u2028"), []byte(`\u2028`))
	raw = bytes.ReplaceAll(raw, []byte("\u2029"), []byte(`\u2029`))
	return raw
}

// serveH serves /h/<cap>/ with the bridge of the module.
func (h *Host) serveH(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/h/")
	token, _, _ := strings.Cut(rest, "/")
	if token == "" {
		writeError(w, http.StatusNotFound, "not_found", ErrNotFound.Error())
		return
	}
	if err := h.ServeHost(w, r, token, HostPageOptions{Bridge: "/bridge", Reload: h.opts.Reload}); err != nil {
		writeHostError(w, err)
	}
}
