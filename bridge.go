package artifacts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
)

// bridgeCaps lists the capabilities that a host answers, in the order of the
// Ready frame.
//
//nolint:gochecknoglobals // static table, never mutated
var bridgeCaps = []Capability{CapData, CapConnectors, CapDB, CapAsk, CapDownloads, CapAssets, CapComments, CapUser, CapChat, CapLog}

// CodeInvalidArgs is the code of args that do not decode.
const CodeInvalidArgs = "invalid_args"

// Page is what a bridge call opens: the version that the page runs and the
// content link that it came from.
type Page struct {
	Version Version
	Cap     Cap
	Viewer  string
}

// Handler answers the methods of one capability.
type Handler interface {
	Handle(ctx context.Context, p Page, req Request) (any, error)
}

// Comments answers the comments capability of a doc.
type Comments interface {
	List(ctx context.Context, id string, n int, args CommentsListArgs) ([]Comment, error)
	Add(ctx context.Context, id string, n int, args CommentsAddArgs) (Comment, error)
}

// Bridge answers the calls that the host shell makes for the page of an
// artifact.
type Bridge struct {
	host *Host
}

// Bridge returns the bridge of the host.
func (h *Host) Bridge() *Bridge { return &Bridge{host: h} }

// Hello opens the page of the content link token and returns the Ready
// frame. The capabilities are the ones that trebi.json declares and that
// have a handler, plus downloads.
func (b *Bridge) Hello(ctx context.Context, token string, hello Hello) (Ready, error) {
	p, err := b.open(ctx, token)
	if err != nil {
		return Ready{}, err
	}
	if err := checkFrame(hello.V, hello.Type, FrameHello); err != nil {
		return Ready{}, err
	}
	kind := p.Version.Kind
	if p.Version.Manifest != nil && p.Version.Manifest.Type != "" {
		kind = p.Version.Manifest.Type
	}
	return Ready{V: Protocol, Type: FrameReady, Capabilities: b.capabilities(p), Viewer: viewerOf(p.Cap),
		Artifact: ReadyArtifact{ID: p.Version.ArtifactID, Version: p.Version.N, Title: p.Version.Title, Type: string(kind)}}, nil
}

// viewerOf gives the viewer of a ready frame from the cap of the page: a share
// reader with the id of its share, a person of the private network with the
// login, an export of the library, else the owner.
func viewerOf(c Cap) Viewer {
	if id, ok := c.Share(); ok {
		return Viewer{Kind: "share", ID: id}
	}
	if _, ok := c.Network(); ok {
		return Viewer{Kind: ViewerNetwork, ID: c.Viewer}
	}
	if c.Viewer == ViewerExport {
		return Viewer{Kind: ViewerExport, ID: ViewerExport}
	}
	return Viewer{Kind: ViewerOwner, ID: ViewerOwner}
}

// Call runs one request of the page that token names.
func (b *Bridge) Call(ctx context.Context, token string, req Request) (Response, error) {
	p, err := b.open(ctx, token)
	if err != nil {
		return Response{}, err
	}
	return b.CallPage(ctx, p, req)
}

// CallPage runs one request of a page that the caller checked itself, such
// as a share.
func (b *Bridge) CallPage(ctx context.Context, p Page, req Request) (Response, error) {
	if err := checkFrame(req.V, req.Type, FrameRequest); err != nil {
		return Response{}, err
	}
	if req.ID == "" {
		return Response{}, Invalid("id", "is required")
	}
	if !slices.Contains(bridgeCaps, req.Capability) {
		return Response{}, Invalid("capability", "unknown capability %q", req.Capability)
	}
	if !p.declared()[req.Capability] {
		return Response{}, &NotDeclaredError{Capability: string(req.Capability)}
	}
	h, ok := b.host.opts.Handlers[req.Capability]
	if !ok {
		return Response{}, ErrUnavailable
	}
	result, err := h.Handle(ctx, p, req)
	if err != nil {
		return Response{}, err
	}
	return respond(req.ID, result)
}

// open verifies the content link token and loads the page.
func (b *Bridge) open(ctx context.Context, token string) (Page, error) {
	if token == "" {
		return Page{}, ErrBadCap
	}
	c, err := b.host.linker.Verify(token)
	if err != nil {
		return Page{}, err
	}
	if err := b.host.allow(ctx, c); err != nil {
		return Page{}, err
	}
	v, err := b.host.store.Version(ctx, c.ArtifactID, c.N)
	if err != nil {
		return Page{}, err
	}
	return Page{Version: v, Cap: c, Viewer: c.Viewer}, nil
}

// capabilities lists the declared capabilities that have a handler, plus
// downloads. A share reader, a person of the private network, and an export
// reader get no comments and no ask: the comments are the ones of the owner,
// and ask runs the AI of the owner.
func (b *Bridge) capabilities(p Page) []Capability {
	var out []Capability
	declared := p.declared()
	_, share := p.Cap.Share()
	_, network := p.Cap.Network()
	guest := share || network || p.Cap.Viewer == ViewerExport
	for _, c := range bridgeCaps {
		if c == CapDownloads {
			// The host saves a file itself, so downloads needs no handler.
			out = append(out, c)
			continue
		}
		if guest && (c == CapComments || c == CapAsk) {
			continue
		}
		// A share and an export have no log. A network viewer has one.
		if c == CapLog && (share || p.Cap.Viewer == ViewerExport) {
			continue
		}
		if !declared[c] {
			continue
		}
		if _, ok := b.host.opts.Handlers[c]; ok {
			out = append(out, c)
		}
	}
	return out
}

// declared lists the capabilities that the manifest of the page names. A doc
// page has comments and user with no declaration. A page of an app description
// has user and log with no declaration.
func (p Page) declared() map[Capability]bool {
	out := map[Capability]bool{}
	var m *Manifest
	if p.Version.Manifest != nil {
		m = p.Version.Manifest
	}
	for _, c := range bridgeCaps {
		if m == nil {
			if p.Version.Kind == KindDoc && (c == CapComments || c == CapUser) {
				out[c] = true
			}
			continue
		}
		if _, named := m.Capabilities[string(c)]; named {
			out[c] = true
		} else if (c == CapComments && m.Type == KindDoc) ||
			(c == CapUser && (m.Type == KindDoc || m.Schema == AppSchema)) ||
			(c == CapLog && m.Schema == AppSchema) {
			out[c] = true
		}
	}
	return out
}

// checkFrame checks the protocol version and the type of a frame.
func checkFrame(v, typ, want string) error {
	if err := (Head{V: v}).Check(); err != nil {
		return Invalid("v", "%s", err.Error())
	}
	if typ != want {
		return Invalid("type", "must be %s", want)
	}
	return nil
}

// respond wraps a result in a Response frame.
func respond(id string, result any) (Response, error) {
	raw, err := json.Marshal(result)
	if err != nil {
		return Response{}, err
	}
	return Response{V: Protocol, Type: FrameResponse, ID: id, Result: raw}, nil
}

// DecodeArgs reads the args of a request and refuses an unknown field. An
// error is a *BridgeError with the code invalid_args.
func DecodeArgs[T any](req Request) (T, error) {
	var v T
	dec := json.NewDecoder(bytes.NewReader(req.Args))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&v); err != nil {
		return v, &BridgeError{Code: CodeInvalidArgs, Message: err.Error()}
	}
	return v, nil
}

// commentsHandler adapts a Comments to the comments capability.
type commentsHandler struct{ comments Comments }

func (c commentsHandler) Handle(ctx context.Context, p Page, req Request) (any, error) {
	switch req.Method {
	case "list":
		args, err := DecodeArgs[CommentsListArgs](req)
		if err != nil {
			return nil, err
		}
		if args.Version == 0 {
			args.Version = p.Version.N
		}
		list, err := c.comments.List(ctx, p.Version.ArtifactID, p.Version.N, args)
		if err != nil {
			return nil, err
		}
		return CommentsListResult{Comments: list}, nil
	case "add":
		args, err := DecodeArgs[CommentsAddArgs](req)
		if err != nil {
			return nil, err
		}
		return c.comments.Add(ctx, p.Version.ArtifactID, p.Version.N, args)
	}
	return nil, Invalid("method", "comments has no method %q", req.Method)
}

// serveBridge answers POST /bridge. The body holds a cap and Hello or
// Request. The route sends no CORS headers, refuses Origin: null, and takes
// only JSON.
func (h *Host) serveBridge(w http.ResponseWriter, r *http.Request) {
	if !h.bridgeGate(w, r) {
		return
	}
	var call BridgeCall
	if err := decodeJSONBody(r, &call); err != nil {
		writeBridgeError(w, err)
		return
	}
	switch {
	case call.Hello != nil:
		ready, err := h.Bridge().Hello(r.Context(), call.Cap, *call.Hello)
		if err != nil {
			writeBridgeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, ready)
	case call.Request != nil:
		res, err := h.Bridge().Call(r.Context(), call.Cap, *call.Request)
		if err != nil {
			writeBridgeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, res)
	default:
		writeError(w, http.StatusBadRequest, "validation", "hello or request is required")
	}
}

// serveBridgeConfirm answers POST /bridge/confirm.
func (h *Host) serveBridgeConfirm(w http.ResponseWriter, r *http.Request) {
	if !h.bridgeGate(w, r) {
		return
	}
	var call ConfirmCall
	if err := decodeJSONBody(r, &call); err != nil {
		writeBridgeError(w, err)
		return
	}
	if _, err := h.Bridge().open(r.Context(), call.Cap); err != nil {
		writeBridgeError(w, err)
		return
	}
	// The module keeps no open confirms: a host that needs them keeps its own.
	writeError(w, http.StatusNotFound, "not_found", ErrNotFound.Error())
}

// bridgeGate applies the rules of the bridge routes: no CORS headers, 403
// for Origin: null, and 415 for a body that is not JSON.
func (h *Host) bridgeGate(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("Origin") == "null" {
		writeError(w, http.StatusForbidden, "forbidden", ErrForbidden.Error())
		return false
	}
	if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		writeError(w, http.StatusUnsupportedMediaType, "invalid", "the body must be application/json")
		return false
	}
	return true
}

// decodeJSONBody reads one JSON object from the body.
func decodeJSONBody(r *http.Request, v any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return &BridgeError{Code: CodeInvalid, Message: err.Error()}
	}
	return nil
}

// writeBridgeError maps an error of a bridge call to its HTTP answer.
func writeBridgeError(w http.ResponseWriter, err error) {
	var rate *RateLimitError
	var undeclared *NotDeclaredError
	var confirm *ConfirmRequiredError
	var bridge *BridgeError
	switch {
	case errors.As(err, &bridge):
		writeErrDetails(w, http.StatusBadRequest, bridge.Code, bridge.Message, bridge.Details)
	case errors.As(err, &rate):
		w.Header().Set("Retry-After", fmt.Sprint(int(rate.RetryAfter.Seconds())+1))
		writeErrDetails(w, http.StatusTooManyRequests, CodeRateLimited, err.Error(), map[string]any{"retry_after_ms": rate.RetryAfter.Milliseconds()})
	case errors.As(err, &undeclared):
		writeErrDetails(w, http.StatusForbidden, CodeNotDeclared, err.Error(), map[string]any{"capability": undeclared.Capability, "name": undeclared.Name})
	case errors.As(err, &confirm):
		writeErrDetails(w, http.StatusConflict, CodeConfirmNeeded, err.Error(), confirm.Confirm)
	case errors.Is(err, ErrBadCap):
		writeError(w, http.StatusForbidden, "forbidden", err.Error())
	case errors.Is(err, ErrCapExpired):
		writeError(w, http.StatusForbidden, "link_expired", err.Error())
	case errors.Is(err, ErrCapRevoked):
		writeError(w, http.StatusGone, CodeRevoked, err.Error())
	case errors.Is(err, ErrUnavailable):
		writeError(w, http.StatusServiceUnavailable, CodeUnavailable, err.Error())
	case errors.Is(err, ErrForbidden):
		writeError(w, http.StatusForbidden, "forbidden", err.Error())
	case errors.Is(err, ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", err.Error())
	default:
		var inv *InvalidError
		if errors.As(err, &inv) {
			writeErrDetails(w, http.StatusUnprocessableEntity, "invalid", err.Error(), map[string]any{"fields": inv.Fields})
			return
		}
		writeError(w, http.StatusInternalServerError, "internal", err.Error())
	}
}
