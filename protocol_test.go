package artifacts

import "testing"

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

func TestAnchorKind(t *testing.T) {
	t.Parallel()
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
		{"board only", Anchor{Board: "b.html"}, AnchorBlock, true},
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
