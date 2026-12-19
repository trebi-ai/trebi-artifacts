package artifacts

import (
	"strings"
	"testing"
)

// TestHostCSPList: hostCSP lists each non-empty route of connect with the origin, in order,
// and skips an empty one.
func TestHostCSPList(t *testing.T) {
	t.Parallel()
	got := hostCSP("http://example.com", []string{"/bridge", "/bridge/confirm", "", "/reload", "/export", "/share", "/share/"}, "cap1")
	for _, d := range strings.Split(got, "; ") {
		if strings.HasPrefix(d, "connect-src ") {
			want := "connect-src http://example.com/bridge http://example.com/bridge/confirm " +
				"http://example.com/reload http://example.com/export http://example.com/share http://example.com/share/"
			if d != want {
				t.Fatalf("connect-src = %q", d)
			}
			return
		}
	}
	t.Fatalf("no connect-src in %q", got)
}
