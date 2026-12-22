package cli

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/trebi-ai/trebi-artifacts/chrome"
)

const cleanPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test</title><style>body{background:#fff;color:#000}</style></head><body><main>ok</main></body></html>`

func needsBrowser(t *testing.T) {
	t.Helper()
	if os.Getenv("TREBI_CHROME_LIVE") != "1" {
		t.Skip("set TREBI_CHROME_LIVE=1 to run against a browser")
	}
	if _, err := chrome.FindBrowser(); err != nil {
		t.Skip("no Chrome or Chromium on this machine")
	}
}

func TestInspectCommandExitCode(t *testing.T) {
	needsBrowser(t)
	shots := filepath.Join(t.TempDir(), "shots")
	code, out, errOut := run(t, Options{}, "inspect", write(t, map[string]string{"index.html": cleanPage}), "--shots", shots)
	if code != 0 {
		t.Fatalf("clean page: code %d, out %q, err %q", code, out, errOut)
	}
	for _, size := range []string{"phone", "tablet", "desktop"} {
		if _, err := os.Stat(filepath.Join(shots, size+".png")); err != nil {
			t.Error(err)
		}
	}
	bad := write(t, map[string]string{"index.html": cleanPage + `<script>console.error("x")</script>`})
	if code, out, errOut = run(t, Options{}, "inspect", bad, "--sizes", "phone"); code != 1 {
		t.Errorf("bad page: code %d, out %q, err %q", code, out, errOut)
	}
}

func TestInspectCommandJSON(t *testing.T) {
	needsBrowser(t)
	_, out, errOut := run(t, Options{}, "inspect", write(t, map[string]string{"index.html": cleanPage}), "--sizes", "desktop", "--route", "/a", "--json")
	var res chrome.InspectResult
	if err := json.Unmarshal([]byte(out), &res); err != nil {
		t.Fatalf("%v: out %q, err %q", err, out, errOut)
	}
	if len(res.Pages) != 1 || res.Pages[0].Viewport != "desktop" || res.Pages[0].Route != "/a" || len(res.Pages[0].Findings) != 0 {
		t.Errorf("pages = %+v", res.Pages)
	}
}
