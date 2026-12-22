package artifacts

import (
	"strings"
	"testing"
)

// TestHostCSP: hostCSP lists each non-empty route of connect with the origin, in order, and
// skips an empty one. img-src lists data:, the runtime folder, then each image route with the
// origin: the folder of the crops of the comments.
func TestHostCSP(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name      string
		connect   []string
		images    []string
		directive string
		want      string
	}{
		{
			"connect list",
			[]string{"/bridge", "/bridge/confirm", "", "/reload", "/export", "/share", "/share/"},
			nil,
			"connect-src",
			"http://example.com/bridge http://example.com/bridge/confirm " +
				"http://example.com/reload http://example.com/export http://example.com/share http://example.com/share/",
		},
		{"no image route", nil, nil, "img-src", "data: http://example.com/_t/"},
		{
			"a crop route",
			nil,
			[]string{"/artifacts/tok/comments/"},
			"img-src",
			"data: http://example.com/_t/ http://example.com/artifacts/tok/comments/",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := hostCSP("http://example.com", tc.connect, "cap1", tc.images)
			for _, d := range strings.Split(got, "; ") {
				if strings.HasPrefix(d, tc.directive+" ") {
					if want := tc.directive + " " + tc.want; d != want {
						t.Fatalf("%s = %q, want %q", tc.directive, d, want)
					}
					return
				}
			}
			t.Fatalf("no %s in %q", tc.directive, got)
		})
	}
}
