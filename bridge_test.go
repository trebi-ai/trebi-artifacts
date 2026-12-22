package artifacts_test

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/trebi-ai/trebi-artifacts"
)

// okHandler answers each call with a result.
type okHandler struct{}

func (okHandler) Handle(context.Context, artifacts.Page, artifacts.Request) (any, error) {
	return map[string]any{"ok": true}, nil
}

// hello asks for the ready frame of art_1 for one viewer, and gives the token of its cap.
func hello(t *testing.T, h *artifacts.Host, viewer string) (artifacts.Ready, string) {
	t.Helper()
	token := tokenOf(t, h, viewer)
	ready, err := h.Bridge().Hello(context.Background(), token, artifacts.Hello{V: artifacts.Protocol, Type: artifacts.FrameHello})
	if err != nil {
		t.Fatal(err)
	}
	return ready, token
}

// names lists the capabilities of a ready frame.
func names(caps []artifacts.Capability) []string {
	var out []string
	for _, c := range caps {
		out = append(out, string(c))
	}
	return out
}

// TestViewerOfNetwork: a cap of NetworkViewer gives the ready viewer {network, tailnet:<login>}.
// Cap.Network gives the login back. No other viewer is a network cap.
func TestViewerOfNetwork(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{"index.html": "<p>x</p>"}, artifacts.HostOptions{})
	ready, _ := hello(t, h, artifacts.NetworkViewer("emma@x"))
	if ready.Viewer != (artifacts.Viewer{Kind: artifacts.ViewerNetwork, ID: "tailnet:emma@x"}) {
		t.Fatalf("viewer %+v", ready.Viewer)
	}
	l := artifacts.NewLinker(bytes.Repeat([]byte{7}, 32))
	c, err := l.Verify(l.Mint(artifacts.Cap{ArtifactID: "art_1", N: 1, Viewer: artifacts.NetworkViewer("emma@x"), Expires: time.Now().Add(time.Hour)}))
	if err != nil {
		t.Fatal(err)
	}
	if login, ok := c.Network(); !ok || login != "emma@x" {
		t.Errorf("Network() = %q, %v", login, ok)
	}
	if _, ok := c.Share(); ok {
		t.Error("a network cap is a share cap")
	}
	for _, viewer := range []string{artifacts.ViewerOwner, artifacts.ViewerExport, artifacts.NetworkViewer(""), artifacts.ShareViewer("tailnet:emma@x")} {
		if _, ok := (artifacts.Cap{Viewer: viewer}).Network(); ok {
			t.Errorf("the viewer %q is a network cap", viewer)
		}
	}
}

// TestCapabilitiesNetworkGuest: a network viewer gets no ask and no comments when the manifest
// declares them. The owner gets both.
func TestCapabilitiesNetworkGuest(t *testing.T) {
	t.Parallel()
	h, _ := bundleHost(t, map[string]string{
		"trebi.json": `{"type":"app","entry":"index.html","capabilities":{"ask":{},"comments":{},"db":{}}}`,
		"index.html": "<p>x</p>",
	}, artifacts.HostOptions{Comments: &fakeComments{}, Handlers: map[artifacts.Capability]artifacts.Handler{
		artifacts.CapAsk: okHandler{},
		artifacts.CapDB:  okHandler{},
	}})
	network, _ := hello(t, h, artifacts.NetworkViewer("emma@x"))
	if got := names(network.Capabilities); slices.Contains(got, "ask") || slices.Contains(got, "comments") {
		t.Errorf("a network viewer got ask or comments: %v", got)
	}
	if got := names(network.Capabilities); !slices.Contains(got, "db") || !slices.Contains(got, "downloads") {
		t.Errorf("a network viewer lost db or downloads: %v", got)
	}
	owner, _ := hello(t, h, artifacts.ViewerOwner)
	if got := names(owner.Capabilities); !slices.Contains(got, "ask") || !slices.Contains(got, "comments") {
		t.Errorf("the owner lost ask or comments: %v", got)
	}
}

// TestAppPageDeclaresUser: a page of an app description (trebi-app/1) has user with no
// declaration, so user.get reaches the handler. A plain page has no user: user.get gets
// not_declared. The same holds for log.
func TestAppPageDeclaresUser(t *testing.T) {
	t.Parallel()
	open := func(manifest string) (*artifacts.Host, []artifacts.Capability, string) {
		t.Helper()
		h, _ := bundleHost(t, map[string]string{"trebi.json": manifest, "index.html": "<p>x</p>"},
			artifacts.HostOptions{Handlers: map[artifacts.Capability]artifacts.Handler{artifacts.CapUser: okHandler{}, artifacts.CapLog: okHandler{}}})
		ready, token := hello(t, h, artifacts.ViewerOwner)
		return h, ready.Capabilities, token
	}
	get := artifacts.Request{V: artifacts.Protocol, Type: artifacts.FrameRequest, ID: "1", Capability: artifacts.CapUser, Method: "get"}

	h, caps, token := open(`{"schema":"trebi-app/1","kind":"app","title":"Notes","entry":"index.html","capabilities":{"db":{}}}`)
	if !slices.Contains(caps, artifacts.CapUser) {
		t.Errorf("a page of an app description has no user: %v", caps)
	}
	if !slices.Contains(caps, artifacts.CapLog) {
		t.Errorf("a page of an app description has no log: %v", caps)
	}
	res, err := h.Bridge().Call(context.Background(), token, get)
	if err != nil || !strings.Contains(string(res.Result), "ok") {
		t.Errorf("user.get on an app page = %s, %v", res.Result, err)
	}

	h, caps, token = open(`{"type":"app","entry":"index.html","capabilities":{"db":{}}}`)
	if slices.Contains(caps, artifacts.CapUser) || slices.Contains(caps, artifacts.CapLog) {
		t.Errorf("a plain page has user or log: %v", caps)
	}
	var undeclared *artifacts.NotDeclaredError
	if _, err := h.Bridge().Call(context.Background(), token, get); !errors.As(err, &undeclared) {
		t.Errorf("user.get on a plain page = %v, want not_declared", err)
	}
}
