package artifacts

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// HostPageOptions are the options of the host page of a content link.
type HostPageOptions struct {
	// Bridge is the URL of the bridge route of the host. It may hold {id},
	// which becomes the artifact id. The default is /bridge.
	Bridge string
	// Reload is the URL of the SSE route that sends one event when the
	// artifact changes. Empty means no reload.
	Reload string
}

// HostConfig is the JSON that the host page reads at the marker. V is 1.
// Page is the content link of the page. Cap is its token. Bridge and Reload
// are the routes that the host page may call. Ready is the answer to hello
// of a page with no bridge. Frames and Popups say what the page does in a
// frame; Popups adds the popup flags to the sandbox of the page.
type HostConfig struct {
	V      int    `json:"v"`
	Page   string `json:"page"`
	Cap    string `json:"cap"`
	Bridge string `json:"bridge,omitempty"`
	Ready  *Ready `json:"ready,omitempty"`
	Title  string `json:"title"`
	Type   Kind   `json:"type"`
	Frames bool   `json:"frames"`
	Popups bool   `json:"popups"`
	Reload string `json:"reload,omitempty"`
}

// hostMarker is the place of the config in host.html.
const hostMarker = "<!--trebi:host-->"

// hostCSP is the policy of the host page. The page may run only the scripts
// of the runtime folder, and it may call only the bridge routes of its
// config. origin is scheme://host, with no path.
func hostCSP(origin, bridge, reload, cap string) string {
	connect := []string{origin + bridge, origin + bridge + "/confirm"}
	if reload != "" {
		connect = append(connect, origin+reload)
	}
	return strings.Join([]string{
		"default-src 'none'",
		"script-src " + origin + "/_t/",
		"style-src " + origin + "/_t/ 'unsafe-inline'",
		"connect-src " + strings.Join(connect, " "),
		"frame-src " + origin + "/a/" + cap + "/",
		"img-src data:",
		"base-uri 'none'",
		"form-action 'none'",
	}, "; ")
}

// ServeHost writes the host page of the content link token. It verifies the
// cap, reads the version, fills the config, and writes host.html with the
// host CSP. Errors: ErrBadCap, ErrCapExpired, ErrNotFound, and the errors of
// the store.
func (h *Host) ServeHost(w http.ResponseWriter, r *http.Request, token string, o HostPageOptions) error {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeError(w, http.StatusMethodNotAllowed, "invalid", "the host page answers GET")
		return nil
	}
	c, err := h.linker.Verify(token)
	if err != nil {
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
		V:      1,
		Page:   linkURL(token, v),
		Cap:    token,
		Bridge: bridge,
		Title:  v.Title,
		Type:   kind,
		Frames: viewers[v.Kind].frames,
		Popups: viewers[v.Kind].popups,
		Reload: o.Reload,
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
	hdr.Set("Content-Security-Policy", hostCSP(scheme+"://"+host, bridge, o.Reload, token))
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
