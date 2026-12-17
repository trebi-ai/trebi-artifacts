package artifacts

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const claudeSample = `import { useState } from "react";
import { LineChart, Line } from "recharts";
import { Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function App() {
  const [n, setN] = useState(0);
  return (
    <Card>
      <CardContent>
        <button onClick={() => setN(n + 1)}><Plus /> {n}</button>
        <LineChart width={200} height={100} data={[{ v: n }]}><Line dataKey="v" /></LineChart>
      </CardContent>
    </Card>
  );
}
`

func TestJSXBuild(t *testing.T) {
	t.Parallel()
	b := NewJSXBuilder(testImportMap())
	cases := []struct {
		name      string
		files     map[string]string
		entry     string
		wantJS    []string // in the output
		wantCSS   bool
		wantField string // field of the first error
		wantMsg   string // part of its message
	}{
		{
			name:   "claude sample",
			files:  map[string]string{"App.jsx": claudeSample},
			entry:  "App.jsx",
			wantJS: []string{`from "react"`, `from "recharts"`, `from "lucide-react"`, `from "@/components/ui/card"`, `from "react/jsx-runtime"`, "export"},
		},
		{
			name: "tsx types strip",
			files: map[string]string{"App.tsx": `import { useState } from "react";
type Props = { label?: string };
export default function App({ label = "x" }: Props) {
  const [n] = useState<number>(1);
  return <p>{label}{n}</p>;
}
`},
			entry:  "App.tsx",
			wantJS: []string{`from "react"`},
		},
		{
			name: "relative import bundles",
			files: map[string]string{
				"App.jsx":        `import Chart from "./chart.jsx"; import data from "./data/rows.json"; export default function App() { return <Chart rows={data} />; }`,
				"chart.jsx":      `export default function Chart({ rows }) { return <p>CHART_MARK {rows.length}</p>; }`,
				"data/rows.json": `[1,2,3]`,
			},
			entry:  "App.jsx",
			wantJS: []string{"CHART_MARK"},
		},
		{
			name: "folder import without extension and css",
			files: map[string]string{
				"src/App.jsx":        `import "./app.css"; import { Box } from "./parts"; export default function App() { return <Box />; }`,
				"src/app.css":        `.a { color: red }`,
				"src/parts/index.js": `export const Box = () => null;`,
			},
			entry:   "src/App.jsx",
			wantCSS: true,
		},
		{
			name:      "unknown package",
			files:     map[string]string{"App.jsx": "import x from \"left-pad\";\nexport default function App() { return x; }\n"},
			entry:     "App.jsx",
			wantField: "files.App.jsx:1:15",
			wantMsg:   "package left-pad is not available in Trebi; use one of: ",
		},
		{
			name:      "missing relative file",
			files:     map[string]string{"App.jsx": "import x from \"./nope\";\nexport default x;\n"},
			entry:     "App.jsx",
			wantField: "files.App.jsx:1:15",
			wantMsg:   `file "nope" is not in the bundle`,
		},
		{
			name:      "syntax error",
			files:     map[string]string{"App.jsx": "import { useState } from \"react\";\n\nexport default function App() {\n  return <div>\n}\n"},
			entry:     "App.jsx",
			wantField: "files.App.jsx:6:1",
			wantMsg:   "Unexpected end of file",
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			files := map[string][]byte{}
			for p, s := range c.files {
				files[p] = []byte(s)
			}
			out, err := b.Build(context.Background(), files, c.entry)
			if c.wantField != "" {
				var inv *InvalidError
				if !errors.As(err, &inv) || len(inv.Fields) == 0 {
					t.Fatalf("err = %v, want InvalidError", err)
				}
				f := inv.Fields[0]
				if f.Field != c.wantField {
					t.Fatalf("field = %q, want %q (%v)", f.Field, c.wantField, inv)
				}
				if !strings.Contains(f.Message, c.wantMsg) {
					t.Fatalf("message = %q, want %q", f.Message, c.wantMsg)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			for _, w := range c.wantJS {
				if !strings.Contains(string(out.JS), w) {
					t.Errorf("output misses %q:\n%s", w, out.JS)
				}
			}
			if (len(out.CSS) > 0) != c.wantCSS {
				t.Errorf("css = %q, want css %v", out.CSS, c.wantCSS)
			}
		})
	}
}

func TestJSXBuildPackageList(t *testing.T) {
	t.Parallel()
	_, err := NewJSXBuilder(testImportMap()).Build(context.Background(),
		map[string][]byte{"App.jsx": []byte(`import "left-pad";`)}, "App.jsx")
	var inv *InvalidError
	if !errors.As(err, &inv) {
		t.Fatal(err)
	}
	for _, want := range []string{"react", "recharts", "three", "@/components/ui/<name>"} {
		if !strings.Contains(inv.Fields[0].Message, want) {
			t.Errorf("list misses %s: %s", want, inv.Fields[0].Message)
		}
	}
	if strings.Contains(inv.Fields[0].Message, "ui/card") {
		t.Errorf("list names a ui component: %s", inv.Fields[0].Message)
	}
}

func TestJSXPage(t *testing.T) {
	t.Parallel()
	b := NewJSXBuilder(testImportMap())
	page := string(b.Page(`A <b> & "c"`, Build{JS: []byte("x"), CSS: []byte("y")}))
	for _, want := range []string{
		`<title>A &lt;b&gt; &amp; &#34;c&#34;</title>`,
		`<script type="importmap">{"imports":{`,
		`href="/_t/react@1/theme.css"`, `href="__build/app.css"`, `<script src="/_t/react@1/tailwind.js"></script>`,
		`<div id="root"></div>`, `import { mount } from "/_t/react@1/boot.js"`, `import * as page from "./__build/app.js"`,
		`mount(page, document.getElementById("root"))`,
	} {
		if !strings.Contains(page, want) {
			t.Errorf("page misses %s:\n%s", want, page)
		}
	}
	if strings.Contains(string(b.Page("t", Build{JS: []byte("x")})), "app.css") {
		t.Error("page links a style file that does not exist")
	}
}

func TestIsJSXEntry(t *testing.T) {
	t.Parallel()
	for p, want := range map[string]bool{"App.jsx": true, "a/B.TSX": true, "x.js": false, "x.html": false, "jsx": false} {
		if isJSXEntry(p) != want {
			t.Errorf("isJSXEntry(%q) = %v", p, !want)
		}
	}
}
func TestJSXBuildIgnoresDisk(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "App.jsx"), []byte("export default 1;"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	out, err := NewJSXBuilder(testImportMap()).Build(context.Background(),
		map[string][]byte{"App.jsx": []byte("export default 2;")}, "App.jsx")
	if err != nil || !strings.Contains(string(out.JS), "2") || strings.Contains(string(out.JS), "default 1") {
		t.Fatalf("out = %s, err = %v", out.JS, err)
	}
}


func testImportMap() ImportMap {
	return ImportMap{Imports: map[string]string{
		"react":                  "/_t/react@1/react.js",
		"react/jsx-runtime":      "/_t/react@1/jsx-runtime.js",
		"recharts":               "/_t/react@1/recharts.js",
		"lucide-react":           "/_t/react@1/lucide-react.js",
		"@/components/ui/card":   "/_t/react@1/ui/card.js",
		"@/components/ui/button": "/_t/react@1/ui/button.js",
		"three":                  "https://cdn.jsdelivr.net/npm/three@0.128.0/+esm",
		"@trebi/runtime":         "/_t/elements@1/trebi.js",
	}}
}
