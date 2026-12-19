package artifacts

import (
	"encoding/json"
	"io/fs"
	"slices"
	"strings"
	"testing"

	"github.com/google/jsonschema-go/jsonschema"

	"github.com/trebi-ai/trebi-artifacts/contract"
)

func TestParseManifestIcon(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, body, field string
	}{
		{"png", `{"entry":"index.html","icon":"logo.png"}`, ""},
		{"in a folder", `{"entry":"index.html","icon":"assets/logo.svg"}`, ""},
		{"webp", `{"entry":"index.html","icon":"logo.webp"}`, ""},
		{"ico", `{"entry":"index.html","icon":"logo.ico"}`, ""},
		{"empty", `{"entry":"index.html","icon":""}`, ""},
		{"text", `{"entry":"index.html","icon":"logo.txt"}`, "manifest.icon"},
		{"upper case", `{"entry":"index.html","icon":"assets/logo.PNG"}`, "manifest.icon"},
		{"absolute", `{"entry":"index.html","icon":"/logo.png"}`, "manifest.icon"},
		{"parent", `{"entry":"index.html","icon":"../logo.png"}`, "manifest.icon"},
		{"a number", `{"entry":"index.html","icon":1}`, "manifest"},
	}
	for _, c := range cases {
		m, errs := ParseManifest([]byte(c.body))
		if c.field == "" {
			if len(errs) != 0 || m == nil {
				t.Errorf("%s: %+v %v", c.name, m, errs)
			}
			continue
		}
		if len(errs) != 1 || errs[0].Field != c.field {
			t.Errorf("%s: %v, want one error on %s", c.name, errs, c.field)
		}
	}
	m, errs := ParseManifest([]byte(`{"entry":"index.html","icon":"assets/logo.svg"}`))
	if len(errs) != 0 || m.Icon != "assets/logo.svg" {
		t.Errorf("icon = %q, %v", m.Icon, errs)
	}
}

func TestCheckPaths(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		paths []string
		ok    bool
	}{
		{"nested", []string{"assets/logo.svg"}, true},
		{"several", []string{"index.html", "js/app.js", "trebi.json"}, true},
		{"parent", []string{"../x"}, false},
		{"inner parent", []string{"a/../x"}, false},
		{"absolute", []string{"/a"}, false},
		{"backslash", []string{`a\b`}, false},
		{"reserved", []string{"_t/x"}, false},
		{"empty", []string{""}, false},
		{"empty segment", []string{"a//b"}, false},
		{"dot segment", []string{"./a"}, false},
		{"nul", []string{"a\x00b"}, false},
		{"case twin", []string{"A.js", "a.js"}, false},
		{"256 bytes", []string{strings.Repeat("a", 256)}, true},
		{"257 bytes", []string{strings.Repeat("a", 257)}, false},
	}
	for _, c := range cases {
		if errs := checkPaths(c.paths); (len(errs) == 0) != c.ok {
			t.Errorf("%s: errors %v, want ok=%v", c.name, errs, c.ok)
		}
	}
}

func TestParseManifest(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, body, field string
	}{
		{"full", `{"type":"app","entry":"index.html","elements":"1","capabilities":{"data":{},"ask":{},"files":{}},
			"datasets":{"sales":{"q":1}},"params":[{"name":"p","type":"number","default":"1"}]}`, ""},
		{"no type", `{"entry":"index.html"}`, ""},
		{"doc", `{"type":"doc"}`, ""},
		{"doc entry", `{"type":"doc","entry":"notes/a.md"}`, ""},
		{"doc html entry", `{"type":"doc","entry":"index.html"}`, "manifest.entry"},
		{"canvas", `{"type":"canvas"}`, ""},
		{"canvas entry", `{"type":"canvas","entry":"plan/board.json"}`, ""},
		{"canvas html entry", `{"type":"canvas","entry":"index.html"}`, "manifest.entry"},
		{"unknown type", `{"type":"x","entry":"index.html"}`, "manifest.type"},
		{"elements", `{"entry":"index.html","elements":"x"}`, "manifest.elements"},
		{"capability", `{"entry":"index.html","capabilities":{"teleport":{}}}`, "manifest.capabilities.teleport"},
		{"no entry", `{"type":"app"}`, "manifest.entry"},
		{"bad entry", `{"entry":"../x"}`, "manifest.entry"},
		{"unknown field", `{"entry":"index.html","x":1}`, "manifest"},
		{"not json", `{`, "manifest"},
		{"report", `{"type":"doc","report":{"subject":"Cars in {{.city}}","to":["ana@example.com"],"locale":"pt-BR","theme":{"accent":"#2563eb"}}}`, ""},
		{"report on an app", `{"entry":"index.html","report":{}}`, "manifest.report"},
		{"report bad to", `{"type":"doc","report":{"to":["not an address"]}}`, "manifest.report.to"},
		{"report bad accent", `{"type":"doc","report":{"theme":{"accent":"blue"}}}`, "manifest.report.theme"},
		{"report bad palette", `{"type":"doc","report":{"theme":{"palette":["#4b4fd6","red"]}}}`, "manifest.report.theme"},
		{"report data is the entry", `{"type":"doc","report":{"data":"doc.md"}}`, "manifest.report.data"},
		{"report same paths", `{"type":"doc","report":{"template":"a.json","schema":"a.json"}}`, "manifest.report.schema"},
		{"report bad subject", `{"type":"doc","report":{"subject":"{{.city"}}`, "manifest.report.subject"},
		{"report bad locale", `{"type":"doc","report":{"locale":"not a locale"}}`, "manifest.report.locale"},
	}
	for _, c := range cases {
		m, errs := ParseManifest([]byte(c.body))
		if c.field == "" {
			if len(errs) != 0 || m == nil || !slices.Contains([]Kind{KindApp, KindDoc, KindCanvas}, m.Type) {
				t.Errorf("%s: %+v %v", c.name, m, errs)
			}
			continue
		}
		if len(errs) == 0 || errs[0].Field != c.field {
			t.Errorf("%s: errors %v, want field %s", c.name, errs, c.field)
		}
	}
}

func TestReportDefaults(t *testing.T) {
	t.Parallel()
	m, errs := ParseManifest([]byte(`{"type":"doc","report":{}}`))
	if len(errs) > 0 {
		t.Fatal(errs)
	}
	want := ReportSpec{Template: DefaultReportTemplate, Schema: ReportSchema, Data: ReportData, Locale: ReportLocale}
	if r := m.Report; r == nil || r.Template != want.Template || r.Schema != want.Schema || r.Data != want.Data || r.Locale != want.Locale || r.Theme != nil {
		t.Fatalf("report %+v", m.Report)
	}
}

func TestResolveEntry(t *testing.T) {
	t.Parallel()
	app := &Manifest{Type: KindApp, Entry: "web/main.html"}
	cases := []struct {
		name  string
		m     *Manifest
		paths []string
		want  string
	}{
		{"one file", nil, []string{"report.md"}, "report.md"},
		{"index", nil, []string{"a.js", "index.html", "b.css"}, "index.html"},
		{"several without index", nil, []string{"a.js", "b.css"}, ""},
		{"none", nil, nil, ""},
		{"manifest entry", app, []string{"trebi.json", "web/main.html", "index.html"}, "web/main.html"},
		{"manifest entry missing", app, []string{"trebi.json", "index.html"}, ""},
		{"manifest with no entry", &Manifest{Type: KindApp}, []string{"index.html"}, ""},
	}
	for _, c := range cases {
		got, errs := resolveEntry(c.m, c.paths)
		if (c.want == "") != (len(errs) > 0) || got != c.want {
			t.Errorf("%s: got %q %v, want %q", c.name, got, errs, c.want)
		}
	}
}

func TestFileMIME(t *testing.T) {
	t.Parallel()
	cases := []struct {
		path, head, want string
	}{
		{"app.js", "", "text/javascript"},
		{"app.mjs", "", "text/javascript"},
		{"App.JS", "", "text/javascript"},
		{"s.css", "", "text/css"},
		{"m.wasm", "", "application/wasm"},
		{"f.woff2", "", "font/woff2"},
		{"d.json", "", "application/json"},
		{"logo.svg", "", "image/svg+xml"},
		{"index.html", "", "text/html; charset=utf-8"},
		{"c.tsx", "", "text/plain; charset=utf-8"},
		{"README", "plain words", "text/plain; charset=utf-8"},
		{"blob", "\x00\x01\x02", "application/octet-stream"},
		{"pic", "\x89PNG\r\n\x1a\n", "image/png"},
	}
	for _, c := range cases {
		if got := fileMIME(c.path, []byte(c.head)); got != c.want {
			t.Errorf("%s: %q, want %q", c.path, got, c.want)
		}
	}
}

// TestManifestSchemaFixtures checks that ParseManifest and the published
// JSON Schema agree on every fixture.
func TestManifestSchemaFixtures(t *testing.T) {
	t.Parallel()
	raw, err := fs.ReadFile(contract.FS(), "manifest.schema.json")
	if err != nil {
		t.Fatal(err)
	}
	var sch jsonschema.Schema
	if err := json.Unmarshal(raw, &sch); err != nil {
		t.Fatal(err)
	}
	res, err := sch.Resolve(nil)
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, valid := range []bool{true, false} {
		dir := "manifest/" + map[bool]string{true: "valid", false: "invalid"}[valid]
		paths, _ := fs.Glob(contract.FS(), dir+"/*.json")
		if len(paths) == 0 {
			t.Fatalf("no fixtures in %s", dir)
		}
		for _, p := range paths {
			data, err := fs.ReadFile(contract.FS(), p)
			if err != nil {
				t.Fatal(err)
			}
			var doc any
			if err := json.Unmarshal(data, &doc); err != nil {
				t.Fatalf("%s: %v", p, err)
			}
			schemaOK := res.Validate(doc) == nil
			_, errs := ParseManifest(data)
			if schemaOK != valid || (len(errs) == 0) != valid {
				t.Errorf("%s: schema ok=%v parser errors=%v, want valid=%v", p, schemaOK, errs, valid)
			}
			n++
		}
	}
	if n < 5 {
		t.Fatalf("only %d fixtures", n)
	}
	var doc struct {
		Properties struct {
			Capabilities struct {
				PropertyNames struct {
					Enum []string `json:"enum"`
				} `json:"propertyNames"`
			} `json:"capabilities"`
		} `json:"properties"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	if got := slices.Sorted(slices.Values(doc.Properties.Capabilities.PropertyNames.Enum)); !slices.Equal(got, slices.Sorted(slices.Values(capabilityKeys))) {
		t.Fatalf("schema capabilities %v differ from the parser %v", got, capabilityKeys)
	}
}
