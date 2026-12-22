package artifacts

import (
	"errors"
	"strings"
	"testing"
)

func TestCommentStateValid(t *testing.T) {
	t.Parallel()
	tests := []struct {
		state CommentState
		valid bool
	}{
		{"pending", true},
		{"open", true},
		{"sent", true},
		{"addressed", true},
		{"resolved", true},
		{"draft", false},
		{"", false},
	}
	for _, tc := range tests {
		t.Run(string(tc.state), func(t *testing.T) {
			t.Parallel()
			if got := tc.state.Valid(); got != tc.valid {
				t.Errorf("Valid() = %v", got)
			}
		})
	}
}

// TestAnchorKind: the seven kinds, in the order of Anchor.Kind. A pixel, a region and a canvas
// position come before a quote and an element. A board with no block is a board. The new kinds
// are not empty, and an anchor with no field is empty.
func TestAnchorKind(t *testing.T) {
	t.Parallel()
	picture := &ImagePoint{X: 412, Y: 96, Natural: Size{W: 1200, H: 800}}
	tests := []struct {
		name  string
		a     Anchor
		kind  AnchorKind
		empty bool
	}{
		{"text", Anchor{Quote: "grows 12%", Prefix: "Revenue "}, AnchorText, false},
		{"text in a block", Anchor{Block: "kpi", Quote: "12%"}, AnchorText, false},
		{"element", Anchor{Element: &ElementAnchor{OID: "start", Tag: "button"}}, AnchorElement, false},
		{"block", Anchor{Block: "revenue"}, AnchorBlock, false},
		{"point before text and element", Anchor{Point: picture, Element: &ElementAnchor{Tag: "img"}, Quote: "x"}, AnchorPoint, false},
		{"region before an element", Anchor{Region: &Box{X: 18, Y: 332, W: 524, H: 54}, Element: &ElementAnchor{Tag: "div"}}, AnchorRegion, false},
		{"canvas on a board", Anchor{Canvas: &Point{X: 1840, Y: 220}, Board: "welcome", Near: "welcome"}, AnchorCanvas, false},
		{"board only", Anchor{Board: "b.html"}, AnchorBoard, false},
		{"board with a block", Anchor{Board: "b.html", Block: "revenue"}, AnchorBlock, false},
		{"nothing", Anchor{}, AnchorBlock, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := tc.a.Kind(); got != tc.kind {
				t.Errorf("Kind() = %s, want %s", got, tc.kind)
			}
			if got := tc.a.Empty(); got != tc.empty {
				t.Errorf("Empty() = %v", got)
			}
		})
	}
}

// TestAnchorCheck: a pixel outside its picture, a region with no area, a canvas position with
// an element or a region, and more than 8 elements under a region give the field of the fault.
// A valid anchor gives no error.
func TestAnchorCheck(t *testing.T) {
	t.Parallel()
	under := func(n int) []ElementAnchor {
		list := make([]ElementAnchor, n)
		for i := range list {
			list[i] = ElementAnchor{Tag: "div"}
		}
		return list
	}
	inPicture := Anchor{Point: &ImagePoint{X: 1199, Y: 799, Natural: Size{W: 1200, H: 800}}, Element: &ElementAnchor{Tag: "img"}}
	tests := []struct {
		name  string
		a     Anchor
		field string
	}{
		{"a pixel at the width of the picture", Anchor{Point: &ImagePoint{X: 1200, Y: 96, Natural: Size{W: 1200, H: 800}}}, "anchor.point"},
		{"a pixel below the picture", Anchor{Point: &ImagePoint{X: 412, Y: 800, Natural: Size{W: 1200, H: 800}}}, "anchor.point"},
		{"a picture with no size", Anchor{Point: &ImagePoint{}}, "anchor.point"},
		{"a region with no width", Anchor{Region: &Box{H: 54}}, "anchor.region"},
		{"a canvas position with an element", Anchor{Canvas: &Point{}, Element: &ElementAnchor{Tag: "a"}}, "anchor.canvas"},
		{"a canvas position with a region", Anchor{Canvas: &Point{}, Region: &Box{W: 1, H: 1}}, "anchor.canvas"},
		{"9 elements under", Anchor{Region: &Box{W: 524, H: 54}, Under: under(9)}, "anchor.under"},
		{"a pixel in the picture", inPicture, ""},
		{"8 elements under", Anchor{Region: &Box{W: 524, H: 54}, Under: under(8)}, ""},
		{"a text", Anchor{Quote: "grows 12%"}, ""},
		{"a block", Anchor{Block: "kpi"}, ""},
		{"a canvas position", Anchor{Canvas: &Point{X: 1840, Y: 220}, Near: "welcome"}, ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			err := tc.a.Check()
			if tc.field == "" {
				if err != nil {
					t.Errorf("Check() = %v", err)
				}
				return
			}
			var e *InvalidError
			if !errors.As(err, &e) || len(e.Fields) != 1 || e.Fields[0].Field != tc.field {
				t.Errorf("Check() = %v, want the field %s", err, tc.field)
			}
		})
	}
}

// TestCommentNewArgsCheck: a snapshot over MaxSnapshotBytes gives too_large, and one at the
// limit passes. A snapshot on a reply is invalid. A comment that is not a reply gives the
// errors of Anchor.Check.
func TestCommentNewArgsCheck(t *testing.T) {
	t.Parallel()
	big := strings.Repeat("a", MaxSnapshotBytes+1)
	tests := []struct {
		name string
		args CommentNewArgs
		code string
	}{
		{"a snapshot over the limit", CommentNewArgs{Anchor: Anchor{Block: "kpi"}, Snapshot: &DOMSnapshot{HTML: big}}, CodeTooLarge},
		{"a snapshot at the limit", CommentNewArgs{Anchor: Anchor{Block: "kpi"}, Snapshot: &DOMSnapshot{HTML: big[:MaxSnapshotBytes]}}, ""},
		{"a snapshot on a reply", CommentNewArgs{ParentID: "c1", Snapshot: &DOMSnapshot{HTML: "<!doctype html><html></html>"}}, CodeInvalid},
		{"a reply with no anchor", CommentNewArgs{ParentID: "c1"}, ""},
		{"a bad anchor", CommentNewArgs{Anchor: Anchor{Region: &Box{}}}, CodeInvalid},
		{"a comment with no snapshot", CommentNewArgs{Anchor: Anchor{Block: "kpi"}}, ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			err := tc.args.Check()
			code := ""
			var e *BridgeError
			var fields *InvalidError
			switch {
			case errors.As(err, &e):
				code = e.Code
			case errors.As(err, &fields):
				code = CodeInvalid
			case err != nil:
				code = err.Error()
			}
			if code != tc.code {
				t.Errorf("Check() = %v, want the code %q", err, tc.code)
			}
		})
	}
}
