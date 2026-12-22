package artifacts

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"path"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/trebi-ai/trebi-artifacts/contract"
)

// TestErrorCodeFixtures proves that the Go list of the error codes and the error fixtures agree: each code has its fixture, and each fixture names a code.
func TestErrorCodeFixtures(t *testing.T) {
	t.Parallel()
	fixtures := map[string]bool{}
	err := fs.WalkDir(contract.FS(), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasPrefix(path.Base(p), "error.") || !strings.HasSuffix(p, ".json") {
			return err
		}
		raw, err := fs.ReadFile(contract.FS(), p)
		if err != nil {
			return err
		}
		var frame struct {
			Error struct {
				Code string `json:"code"`
			} `json:"error"`
		}
		if err := json.Unmarshal(raw, &frame); err != nil {
			return err
		}
		code := strings.TrimSuffix(strings.TrimPrefix(path.Base(p), "error."), ".json")
		if frame.Error.Code != code {
			t.Errorf("%s: the frame says %q", p, frame.Error.Code)
		}
		fixtures[code] = true
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	known := map[string]bool{}
	for _, code := range ErrorCodes() {
		known[code] = true
		if !fixtures[code] {
			t.Errorf("the code %q has no fixture error.%s.json", code, code)
		}
	}
	for code := range fixtures {
		if !known[code] {
			t.Errorf("the fixture error.%s.json names a code that ErrorCodes does not list", code)
		}
	}
}

// TestContractFixtures decodes each fixture of trebi-artifact/1 into its type
// and encodes it back to the same JSON.
func TestContractFixtures(t *testing.T) {
	t.Parallel()
	err := fs.WalkDir(contract.FS(), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !strings.HasSuffix(p, ".json") || p == "manifest.schema.json" {
			return nil
		}
		raw, err := fs.ReadFile(contract.FS(), p)
		if err != nil {
			return err
		}
		var v any = &map[string]any{}
		var head struct {
			V string `json:"v"`
		}
		_ = json.Unmarshal(raw, &head)
		switch base := path.Base(p); {
		case base == "request.log.write.json":
			v = &Request{}
			checkBody(t, p, raw, "args", &LogWriteArgs{})
		case base == "response.log.write.json":
			v = &Response{}
			checkBody(t, p, raw, "result", &LogWriteResult{})
		case strings.HasPrefix(base, "request.chat."):
			v = &Request{}
			checkBody(t, p, raw, "args", chatArgs(base))
		case strings.HasPrefix(base, "response.chat."):
			v = &Response{}
			checkBody(t, p, raw, "result", chatResult(base))
		case strings.HasPrefix(p, "chat/"):
			v = &ChatFrame{}
			if err := decodeStrict(raw, &ChatFrame{}); err != nil {
				t.Errorf("%s: %v", p, err)
			}
		case base == "hello.json":
			v = &Hello{}
		case strings.HasPrefix(base, "ready."):
			v = &Ready{}
		case strings.HasPrefix(base, "request."):
			v = &Request{}
		case strings.HasPrefix(base, "response."):
			v = &Response{}
		case strings.HasPrefix(base, "error.") && head.V != "":
			v = &ErrorFrame{}
		case strings.HasPrefix(base, "error."):
			v = &struct {
				Error struct {
					Code    string          `json:"code"`
					Message string          `json:"message"`
					Details json.RawMessage `json:"details,omitempty"`
				} `json:"error"`
			}{}
		case strings.HasPrefix(base, "event."):
			v = &Event{}
		case base == "cancel.json":
			v = &Cancel{}
		case strings.HasPrefix(base, "bridge-call."), strings.HasPrefix(base, "app-bridge-call."):
			v = &BridgeCall{}
		case base == "bridge-confirm.json":
			v = &ConfirmCall{}
		case base == "bridge-confirm-denied.json":
			v = &ConfirmDenied{}
		// The comments decode into their type: the states, the batch, the anchors, the crops and the delivery.
		case base == "response.comments.list.json", base == "response.comments.list.crop.json",
			base == "response.comments.list.batches.json", base == "response.comments.list.all.json":
			v = &struct {
				V      string             `json:"v"`
				Type   string             `json:"type"`
				ID     string             `json:"id"`
				Result CommentsListResult `json:"result"`
			}{}
		case strings.HasPrefix(p, "records/"):
			if v = recordFixture(base); v == nil {
				t.Errorf("%s: no type", p)
				return nil
			}
		case strings.HasPrefix(base, "host-config."):
			v = &HostConfig{}
		case strings.HasPrefix(base, "host-session.link."):
			v = &HostSessionLink{}
		case strings.HasPrefix(base, "host-session.list."):
			v = &HostSessionList{}
		case strings.HasPrefix(base, "host-session.set."):
			v = &HostSessionSet{}
		// The cases of the match of an anchor: its anchor and the match that it wants.
		case strings.HasPrefix(p, "anchor/") && base == "anchor.json":
			v = &Anchor{}
		case strings.HasPrefix(p, "anchor/") && base == "want.json":
			v = &AnchorMatch{}
		case base == "dataset-index.v1.json" || strings.HasSuffix(p, "_dataset.json"):
			v = &DatasetIndex{}
		}
		if err := json.Unmarshal(raw, v); err != nil {
			t.Errorf("%s: %v", p, err)
			return nil
		}
		// The call of an app page has no cap: the app knows the person from the request.
		if call, ok := v.(*BridgeCall); ok && strings.HasPrefix(path.Base(p), "app-bridge-call.") && call.Cap != "" {
			t.Errorf("%s: the call of an app page has a cap", p)
		}
		if e, ok := v.(*Event); ok {
			switch e.Name {
			case EventFilesChanged:
				var d FilesChanged
				if err := json.Unmarshal(e.Data, &d); err != nil || len(d.Paths) == 0 {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventPageScroll, EventScrollRestore:
				var d Scroll
				if err := json.Unmarshal(e.Data, &d); err != nil {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventPageLive:
				var d PageLiveData
				if err := json.Unmarshal(e.Data, &d); err != nil || !d.Patch {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventPagePatched:
				var d PagePatchedData
				if err := json.Unmarshal(e.Data, &d); err != nil || len(d.Changes) == 0 {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventPageRemount:
				var d PageRemountData
				if err := json.Unmarshal(e.Data, &d); err != nil || d.Anchor == nil {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventLiveJump:
				var d LiveJumpData
				if err := json.Unmarshal(e.Data, &d); err != nil || (d.Target == "" && d.Board == "") {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventCommentPins:
				var d struct {
					Pins []struct {
						State  CommentState `json:"state"`
						Anchor Anchor       `json:"anchor"`
					} `json:"pins"`
				}
				if err := json.Unmarshal(e.Data, &d); err != nil || len(d.Pins) == 0 {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventCommentRegion:
				var d struct {
					Box Box `json:"box"`
				}
				if err := decodeStrict(e.Data, &d); err != nil || d.Box.W <= 0 || d.Box.H <= 0 {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventCommentUnder:
				var d struct {
					Under []ElementAnchor `json:"under"`
					Image *ImageBox       `json:"image"`
				}
				if err := decodeStrict(e.Data, &d); err != nil || len(d.Under) == 0 || d.Image == nil {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventCommentSnapshotted:
				var d struct {
					HTML    string `json:"html"`
					Skipped string `json:"skipped"`
				}
				if err := decodeStrict(e.Data, &d); err != nil || d.HTML == "" {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			case EventCommentAnchored:
				var d CommentsAnchoredArgs
				if err := decodeStrict(e.Data, &d); err != nil || len(d.Reports) == 0 {
					t.Errorf("%s: data = %v, %v", p, d, err)
				}
			}
		}
		var encoded bytes.Buffer
		enc := json.NewEncoder(&encoded)
		enc.SetEscapeHTML(false)
		if err := enc.Encode(v); err != nil {
			t.Errorf("%s: %v", p, err)
			return nil
		}
		var want, got any
		if err := json.Unmarshal(raw, &want); err != nil {
			t.Errorf("%s: %v", p, err)
			return nil
		}
		if err := json.Unmarshal(encoded.Bytes(), &got); err != nil {
			t.Errorf("%s: %v", p, err)
			return nil
		}
		if !reflect.DeepEqual(want, got) {
			t.Errorf("%s: round trip differs\n want %s\n  got %s", p, raw, encoded.String())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// checkBody decodes the args or the result of a fixture into its type and
// refuses an unknown field. A nil type means that the frame has no body.
func checkBody(t *testing.T, p string, raw []byte, key string, v any) {
	t.Helper()
	var frame map[string]json.RawMessage
	if err := json.Unmarshal(raw, &frame); err != nil {
		t.Errorf("%s: %v", p, err)
		return
	}
	if v == nil {
		if body := string(frame[key]); body != "" && body != "{}" {
			t.Errorf("%s: %s = %s, want none", p, key, body)
		}
		return
	}
	if err := decodeStrict(frame[key], v); err != nil {
		t.Errorf("%s: %v", p, err)
	}
}

func chatArgs(base string) any {
	switch strings.TrimSuffix(strings.TrimPrefix(base, "request."), ".json") {
	case ChatOpen:
		return &ChatOpenArgs{}
	case ChatSend:
		return &ChatSendArgs{}
	case ChatInterrupt, ChatClose:
		return &ChatThreadArgs{}
	case ChatAnswer:
		return &ChatAnswerArgs{}
	case ChatHistory:
		return &ChatHistoryArgs{}
	case ChatAttach:
		return &ChatAttachArgs{}
	case ChatPageResult:
		return &ChatPageResultArgs{}
	}
	return nil
}

func chatResult(base string) any {
	switch strings.TrimSuffix(strings.TrimPrefix(base, "response."), ".json") {
	case ChatOptions:
		return &ChatOptionsResult{}
	case ChatOpen:
		return &ChatThread{}
	case ChatSend:
		return &ChatSendResult{}
	case ChatThreads:
		return &ChatThreadsResult{}
	case ChatHistory:
		return &ChatHistoryResult{}
	case ChatAttach:
		return &ChatAttachResult{}
	}
	return nil
}

// recordFixture gives the type of a fixture of records/, or nil.
func recordFixture(base string) any {
	switch base {
	case "types.json":
		return &RecordTypes{}
	case "item.json":
		return &RecordItem{}
	case "page.json":
		return &RecordPage{}
	case "write.add.json", "write.change.json":
		return &RecordWrite{}
	case "removed.json":
		return &RecordRemoved{}
	case "aggregate.json":
		return &RecordAggregate{}
	case "live.hello.json", "live.change.json", "live.resync.json":
		return &LiveFrame{}
	}
	return nil
}

// decodeStrict decodes JSON and refuses a field that the type does not have.
func decodeStrict(raw []byte, v any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}

// TestCommentPickFixtures: the data of each event.comment.pick*.json decodes into an anchor
// with unknown fields refused, the anchor passes Check, and its kind is the one in the name
// of the file.
func TestCommentPickFixtures(t *testing.T) {
	t.Parallel()
	files, err := fs.ReadDir(contract.FS(), ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		name := f.Name()
		if !strings.HasPrefix(name, "event.comment.pick") || !strings.HasSuffix(name, ".json") {
			continue
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			raw, err := fs.ReadFile(contract.FS(), name)
			if err != nil {
				t.Fatal(err)
			}
			var e Event
			if err := decodeStrict(raw, &e); err != nil {
				t.Fatal(err)
			}
			var d struct {
				Anchor Anchor `json:"anchor"`
				Live   bool   `json:"live"`
			}
			if err := decodeStrict(e.Data, &d); err != nil {
				t.Fatal(err)
			}
			// The fixture with no kind in its name is the pick of an element.
			want := string(AnchorElement)
			if name != "event.comment.pick.json" {
				want = strings.TrimSuffix(strings.TrimPrefix(name, "event.comment.pick."), ".json")
			}
			if got := d.Anchor.Kind(); string(got) != want {
				t.Errorf("Kind() = %s, want %s", got, want)
			}
			if err := d.Anchor.Check(); err != nil {
				t.Errorf("Check() = %v", err)
			}
		})
	}
}

func TestAppDesignFiles(t *testing.T) {
	t.Parallel()
	read := func(name string, v any) {
		raw, err := fs.ReadFile(contract.FS(), "app-design/"+name)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(raw, v); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
	}
	var icons struct {
		Glyphs []struct {
			Name  string               `json:"name"`
			Label string               `json:"label"`
			Nodes [][2]json.RawMessage `json:"nodes"`
		} `json:"glyphs"`
	}
	read("icons.json", &icons)
	kebab := regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	kinds := []string{"path", "circle", "rect", "line", "polyline", "polygon", "ellipse"}
	seen := map[string]bool{}
	for _, g := range icons.Glyphs {
		if !kebab.MatchString(g.Name) || seen[g.Name] || g.Label == "" || len(g.Nodes) == 0 {
			t.Errorf("glyph %q: bad or repeated name, no label, or no node", g.Name)
		}
		seen[g.Name] = true
		for _, n := range g.Nodes {
			var kind string
			if err := json.Unmarshal(n[0], &kind); err != nil || !slices.Contains(kinds, kind) {
				t.Errorf("glyph %q: node kind %s", g.Name, n[0])
			}
		}
	}
	if !seen["layout-grid"] {
		t.Error("no default glyph layout-grid")
	}
	var accents struct {
		Default string `json:"default"`
		Names   []struct {
			Name string `json:"name"`
		} `json:"names"`
	}
	read("accents.json", &accents)
	var names []string
	for _, a := range accents.Names {
		names = append(names, a.Name)
	}
	want := strings.Fields("indigo blue sky teal green lime amber orange red rose pink purple slate")
	if !slices.Equal(names, want) || !slices.Contains(names, accents.Default) {
		t.Errorf("accents %v with default %q", names, accents.Default)
	}
}
