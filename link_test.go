package artifacts

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestLinker(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	l := NewLinker([]byte("0123456789abcdef0123456789abcdef"))
	l.now = func() time.Time { return now }
	c := Cap{ArtifactID: "art_1", N: 3, Viewer: "ui", Expires: now.Add(time.Hour)}
	tok := l.Mint(c)

	got, err := l.Verify(tok)
	if err != nil || got != c {
		t.Fatalf("round trip = %+v, %v", got, err)
	}
	body, sig, _ := strings.Cut(tok, ".")
	other := NewLinker([]byte("another key another key another!"))
	other.now = l.now
	for name, bad := range map[string]string{
		"changed body": "x" + body[1:] + "." + sig,
		"changed sig":  body + "." + sig[:len(sig)-1] + "A",
		"no dot":       body,
		"empty":        "",
	} {
		if _, err := l.Verify(bad); !errors.Is(err, ErrBadCap) {
			t.Errorf("%s: err = %v, want ErrBadCap", name, err)
		}
	}
	if _, err := other.Verify(tok); !errors.Is(err, ErrBadCap) {
		t.Errorf("another key: err = %v", err)
	}
	l.now = func() time.Time { return now.Add(time.Hour) }
	if _, err := l.Verify(tok); !errors.Is(err, ErrCapExpired) {
		t.Errorf("expired: err = %v", err)
	}
}

func TestLoadLinkKey(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "sub", "link.key")
	first, err := LoadLinkKey(path)
	if err != nil || len(first) != 32 {
		t.Fatalf("first = %d bytes, %v", len(first), err)
	}
	if fi, err := os.Stat(path); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("mode = %v, %v", fi, err)
	}
	second, err := LoadLinkKey(path)
	if err != nil || !slices.Equal(first, second) {
		t.Fatalf("second differs: %v", err)
	}
	if err := os.WriteFile(path, []byte("short"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadLinkKey(path); err == nil {
		t.Fatal("a short key must fail")
	}
}

func TestContentCSP(t *testing.T) {
	t.Parallel()
	const base = "http://127.0.0.1:7433/a/tok.sig/"
	csp := ContentCSP(base, false, false)
	if !strings.HasPrefix(csp, "sandbox allow-scripts; ") || !strings.Contains(csp, "frame-src 'none'") {
		t.Fatalf("csp = %s", csp)
	}
	dirs := map[string]string{}
	for _, d := range strings.Split(csp, "; ") {
		name, val, _ := strings.Cut(d, " ")
		dirs[name] = val
	}
	runtime := "http://127.0.0.1:7433/_t/"
	for _, name := range []string{"script-src", "style-src", "font-src", "connect-src", "worker-src"} {
		if !strings.Contains(dirs[name], runtime) {
			t.Errorf("%s misses %s: %s", name, runtime, dirs[name])
		}
	}
	// DuckDB-WASM compiles WASM and starts its worker from a blob: URL.
	if !strings.Contains(dirs["script-src"], "'wasm-unsafe-eval'") || !strings.Contains(dirs["worker-src"], "blob:") {
		t.Errorf("wasm or worker source is missing: %v", dirs)
	}
	if dirs["connect-src"] != base+" "+runtime {
		t.Errorf("connect-src = %q", dirs["connect-src"])
	}
	for _, h := range strings.Fields(cdnHosts) {
		if !strings.Contains(dirs["script-src"], h) {
			t.Errorf("script-src misses %s", h)
		}
		if !strings.Contains(dirs["style-src"], h) || !strings.Contains(dirs["font-src"], h) {
			t.Errorf("style-src or font-src misses %s: %v", h, dirs)
		}
	}
	if strings.Contains(dirs["img-src"], "https://") {
		t.Errorf("img-src = %q", dirs["img-src"])
	}
	none := ContentCSP("", true, false)
	if !strings.Contains(none, "connect-src 'none'") || strings.Contains(none, "_t/") || strings.Contains(none, "  ") ||
		!strings.HasSuffix(none, "frame-src 'none'") {
		t.Errorf("empty base: %s", none)
	}
	if framed := ContentCSP(base, true, false); !strings.HasSuffix(framed, "frame-src "+base) || !strings.HasPrefix(framed, "sandbox allow-scripts; ") {
		t.Errorf("frames: %s", framed)
	}
	if plain := ContentCSP("", false, false); !strings.HasPrefix(plain, "sandbox allow-scripts; ") {
		t.Errorf("no popups: %s", plain)
	}
	popups := ContentCSP(base, false, true)
	if !strings.HasPrefix(popups, "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; ") ||
		strings.TrimPrefix(popups, "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox") != strings.TrimPrefix(csp, "sandbox allow-scripts") {
		t.Errorf("popups: %s", popups)
	}
}

// TestOpenLinkPopups gives only the doc viewer page the right to open a new tab.
