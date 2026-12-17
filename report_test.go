package artifacts

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"reflect"
	"strings"
	"testing"
	"text/template"

	"github.com/google/jsonschema-go/jsonschema"

	"github.com/trebi-ai/trebi-artifacts/elements"
)

const carSchema = `{"type":"object","required":["city","cars"],"properties":{
  "city":{"type":"string"},
  "cars":{"type":"array","items":{"type":"object","required":["name","price"],"properties":{
    "name":{"type":"string"},"price":{"type":"number"},"year":{"type":"integer"},"photo":{"type":"string"}}}}}}`

const carTemplate = `# Cars in {{.city}}
{{range .cars}}
{{template "card" (dict "heading" .name "subtitle" (brl .price) "facts" (list (dict "label" "Year" "value" .year)))}}
{{end}}
{{template "kpis" (list (dict "label" "Cars" "value" (len .cars)) (dict "label" "Low" "value" (brl 50000) "tone" "good"))}}

{{template "table" (dict "columns" (list (dict "key" "name" "label" "Car") (dict "key" "price" "label" "Price" "align" "right")) "rows" .cars)}}

{{template "callout" (dict "kind" "warning" "text" "Prices change each day.")}}
`

const carData = `{"city":"Curitiba","cars":[{"name":"Fit | EX","price":61900,"year":2019},{"name":"Civic","price":89500.5,"year":2020}]}`

func TestReportRender(t *testing.T) {
	t.Parallel()
	out, err := carBundle(carTemplate, carData).renderJSON([]byte(carData))
	if err != nil {
		t.Fatal(err)
	}
	md := string(out.Markdown)
	blocks, errs := ParseDoc(out.Markdown)
	if len(errs) > 0 {
		t.Fatalf("parse: %v\n%s", errs, md)
	}
	var ids []string
	for _, b := range blocks {
		ids = append(ids, b.ID)
	}
	if strings.Join(ids, ",") != "card-1,card-2,kpi-3,kpi-4" {
		t.Fatalf("ids %v\n%s", ids, md)
	}
	var card map[string]any
	if err := json.Unmarshal(blocks[0].Body, &card); err != nil || card["heading"] != "Fit | EX" || card["subtitle"] != "R$ 61.900,00" {
		t.Fatalf("card %v %v", card, err)
	}
	var kpi map[string]any
	if err := json.Unmarshal(blocks[2].Body, &kpi); err != nil || kpi["text"] != "2" || kpi["label"] != "Cars" || kpi["delta"] != nil {
		t.Fatalf("kpi %v %v", kpi, err)
	}
	for _, want := range []string{"| Car | Price |\n| --- | ---: |\n| Fit \\| EX | 61900 |\n| Civic | 89500.5 |\n", "> [!WARNING]\n> Prices change each day.\n"} {
		if !strings.Contains(md, want) {
			t.Fatalf("missing %q in\n%s", want, md)
		}
	}
	if out.NoData {
		t.Fatal("no data")
	}
}

func TestReportOverride(t *testing.T) {
	t.Parallel()
	tmpl := `{{define "card"}}
CARD {{.heading}}
{{end}}{{range .cars}}{{template "card" (dict "heading" .name)}}{{end}}`
	out, err := carBundle(tmpl, carData).renderJSON([]byte(carData))
	if err != nil {
		t.Fatal(err)
	}
	if got := string(out.Markdown); !strings.Contains(got, "CARD Civic") || strings.Contains(got, "t-card") {
		t.Fatalf("override %q", got)
	}
}

func TestReportDataErrors(t *testing.T) {
	t.Parallel()
	cases := []struct{ data, field, msg string }{
		{`{"city":"X","cars":[{"name":"a","price":1},{"name":"b","price":2},{"name":"c","price":"3"}]}`, "data.cars[2].price", "must be a number"},
		{`{"city":"X","cars":[{"name":"a","price":1},{"price":2}]}`, "data.cars[1].name", "is required"},
		{`{"cars":[]}`, "data.city", "is required"},
		{`{"city":4,"cars":[]}`, "data.city", "must be a string"},
		{`[1]`, "data", "is not a JSON object"},
	}
	for _, c := range cases {
		_, err := carBundle("x", c.data).renderJSON([]byte(c.data))
		var inv *InvalidError
		if !errors.As(err, &inv) || inv.Fields[0].Field != c.field || inv.Fields[0].Message != c.msg {
			t.Errorf("%s: %v, want %s: %s", c.data, err, c.field, c.msg)
		}
	}
}

func TestReportTemplateLine(t *testing.T) {
	t.Parallel()
	_, err := carBundle("# Cars\n\n{{.town}}\n", carData).renderJSON([]byte(carData))
	var inv *InvalidError
	if !errors.As(err, &inv) || inv.Fields[0].Field != "report.md.tmpl:3" || !strings.Contains(inv.Fields[0].Message, "town") {
		t.Fatalf("missing key: %v", err)
	}
	_, err = carBundle("# Cars\n{{if}}\n", carData).renderJSON([]byte(carData))
	if !errors.As(err, &inv) || inv.Fields[0].Field != "report.md.tmpl:2" {
		t.Fatalf("parse: %v", err)
	}
	b := carBundle("{{.city}}", carData)
	b.spec.Subject = "Cars in {{.town}}"
	if _, err = b.renderJSON([]byte(carData)); !errors.As(err, &inv) || inv.Fields[0].Field != "manifest.report.subject" {
		t.Fatalf("subject: %v", err)
	}
	b.spec.Subject = "Cars in {{.city}}: {{len .cars}}"
	if out, err := b.renderJSON([]byte(carData)); err != nil || out.Subject != "Cars in Curitiba: 2" {
		t.Fatalf("subject %q %v", out.Subject, err)
	}
	b.example = []byte(`{"city":"X","cars":[{"name":"a","price":"x"}]}`)
	if err := b.check(); !errors.As(err, &inv) || inv.Fields[0].Field != "example.cars[0].price" {
		t.Fatalf("example: %v", err)
	}
}

func TestReportFuncs(t *testing.T) {
	t.Parallel()
	cases := []struct{ locale, expr, want string }{
		{"en-US", `{{pct 0.125}}`, "+12.5%"},
		{"en-US", `{{pct -0.05 0}}`, "-5%"},
		{"pt-BR", `{{pct 0.125}}`, "+12,5%"},
		{"pt-BR", `{{brl 1234.5}}`, "R$ 1.234,50"},
		{"en-US", `{{brl 1234.5}}`, "R$ 1.234,50"},
		{"en-US", `{{brl 198900 0}}`, "R$ 198.900"},
		{"en-US", `{{bytes 512}} {{bytes 1536}} {{bytes 3221225472}}`, "512 B 1.5 KiB 3.0 GiB"},
		{"pt-BR", `{{short 999}} {{short 1260000}} {{short -4200}}`, "999 1,3M -4,2K"},
		{"en-US", `{{brl -1234.6 0}}`, "-R$ 1.235"},
		{"en-US", `{{lower "Honda CR-V"}} {{upper "early"}} {{replace "a/b" "/" " / "}}`, "honda cr-v EARLY a / b"},
		{"en-US", `{{money 1234.5}}`, "$1,234.50"},
		{"pt-BR", `{{money 1234.5}}`, "R$ 1.234,50"},
		{"en-US", `{{money -3 "EUR"}}`, "-€3.00"},
		{"pt-BR", `{{num 1234567}}`, "1.234.567"},
		{"en-US", `{{num 3.14159 2}}`, "3.14"},
		{"en-US", `{{int 3.9}}`, "3"},
		{"pt-BR", `{{date "Monday, 2 January 2006" "2026-12-07"}}`, "segunda-feira, 7 dezembro 2026"},
		{"pt-BR", `{{date "2 Jan" "2026-02-01T09:00:00Z"}}`, "1 fev"},
		{"en-US", `{{date "Mon, Jan 2" "2026-12-06T09:00:00Z"}}`, "Sun, Dec 6"},
		{"en-US", `{{default "n/a" ""}}`, "n/a"},
		{"en-US", `{{default "n/a" 0}}`, "0"},
		{"en-US", `{{join ", " (list "a" 2 "c")}}`, "a, 2, c"},
		{"en-US", `{{md "a|b*c_[d]"}}`, `a\|b\*c\_\[d\]`},
		{"en-US", `{{json (dict "a" 1 "b" nil "c" "x\n` + "```" + `")}}`, `{"a":1,"c":"x\n` + "```" + `"}`},
		{"en-US", `{{add 1 2}} {{sub 1 2}} {{mul 2 3}} {{div 1 4}}`, "3 -1 6 0.25"},
		{"en-US", `{{tone 5 10 20}} {{tone 15 10 20}} {{tone 25 10 20}}`, "good warn bad"},
		{"en-US", `{{tone 0.2 0.1 0.05}} {{tone 0.08 0.1 0.05}} {{tone 0.03 0.1 0.05}}`, "good warn bad"},
	}
	for _, c := range cases {
		var buf bytes.Buffer
		err := template.Must(newReportTemplate("t", c.locale).Parse(c.expr)).Execute(&buf, nil)
		if err != nil || buf.String() != c.want {
			t.Errorf("%s %s: %q %v, want %q", c.locale, c.expr, buf.String(), err, c.want)
		}
	}
	for _, expr := range []string{`{{div 1 0}}`, `{{num "x"}}`, `{{dict "a"}}`, `{{date "2006" "yesterday"}}`, `{{money 1 "ZZZZ"}}`} {
		if err := template.Must(newReportTemplate("t", "en-US").Parse(expr)).Execute(&bytes.Buffer{}, nil); err == nil {
			t.Errorf("%s: no error", expr)
		}
	}
}

const healthData = `{"days":[
  {"day":"2026-11-30","hours":5.92,"rhr":66,"stages":{"deep":51,"rem":86,"light":218,"awake":7},"span":"00:12 → 06:14","t":"5.9 h"},
  {"day":"2026-12-01","hours":7.03,"rhr":63,"stages":{"deep":53,"rem":83,"light":258,"awake":5},"span":"00:21 → 07:00","t":"6.6 h"},
  {"day":"2026-12-06","hours":null,"stages":{}}]}`

const healthTemplate = `{{template "kpi" (dict "label" "Resting HR" "value" 64 "unit" "bpm" "delta" "steady" "tone" "info" "spark" (pluck .days "rhr"))}}
{{template "bars" (dict "title" "Hours asleep" "rows" .days "key" "hours" "label" "day" "date" "Mon" "format" "0.0" "unit" " h"
  "min" 0 "max" 9.5 "band" (dict "from" 7 "to" 9 "label" "7–9 h") "ref" (dict "value" 6.4 "label" "last week") "color" 3 "tones" (list 6 7) "invert" true)}}
{{template "bars" (dict "title" "Stages" "rows" .days "label" "day" "date" "Mon 02/01" "text" "t" "note" "span"
  "series" (list (dict "name" "Deep" "key" "stages.deep" "color" "#2c3e9e") (dict "name" "REM" "key" "stages.rem") (dict "name" "Light" "key" "stages.light") (dict "name" "Awake" "key" "stages.awake")))}}
{{template "chart" (dict "title" "Resting HR" "spec" (dict "mark" "line" "x" (dict "field" "day" "type" "nominal") "y" (dict "field" "rhr")) "values" .days "height" 200)}}
`

func TestReportPartials(t *testing.T) {
	t.Parallel()
	b := &ReportTemplate{spec: ReportSpec{Template: DefaultReportTemplate, Schema: ReportSchema, Data: ReportData, Locale: "en-US"},
		template: []byte(healthTemplate), schema: []byte(`{"type":"object"}`)}
	out, err := b.renderJSON([]byte(healthData))
	if err != nil {
		t.Fatal(err)
	}
	blocks, errs := ParseDoc(out.Markdown)
	if len(errs) > 0 || len(blocks) != 4 {
		t.Fatalf("blocks %v %v\n%s", blocks, errs, out.Markdown)
	}
	if out.Locale != "en-US" {
		t.Errorf("locale %q", out.Locale)
	}
	want := []string{
		`{"label":"Resting HR","spark":[66,63,null],"text":"64","tone":"info","unit":"bpm","delta":"steady"}`,
		`{"title":"Hours asleep","min":0,"max":9.5,"unit":" h","format":"0.0","band":{"from":7,"to":9,"label":"7–9 h"},"ref":{"value":6.4,"label":"last week"},"color":3,"tones":[6,7],"invert":true,` +
			`"rows":[{"label":"Mon","value":5.92},{"label":"Tue","value":7.03},{"label":"Sun"}]}`,
		`{"title":"Stages","series":[{"name":"Deep","color":"#2c3e9e"},{"name":"REM"},{"name":"Light"},{"name":"Awake"}],` +
			`"rows":[{"label":"Mon 30/11","values":[51,86,218,7],"text":"5.9 h","note":"00:12 → 06:14"},{"label":"Tue 01/12","values":[53,83,258,5],"text":"6.6 h","note":"00:21 → 07:00"},{"label":"Sun 06/12","values":[null,null,null,null]}]}`,
		`{"height":200,"mark":"line","title":"Resting HR","values":[`,
	}
	for i, w := range want[:3] {
		got := string(bytes.TrimSpace(blocks[i].Body))
		if i == 0 {
			// The map keys of json come in sorted order.
			var g, e map[string]any
			_ = json.Unmarshal([]byte(got), &g)
			_ = json.Unmarshal([]byte(w), &e)
			if !reflect.DeepEqual(g, e) {
				t.Errorf("kpi %s, want %s", got, w)
			}
			continue
		}
		if got != w {
			t.Errorf("block %d\n got %s\nwant %s", i, got, w)
		}
	}
	if got := string(blocks[3].Body); !strings.HasPrefix(got, want[3]) || !strings.Contains(got, `"x":{"field":"day","sort":"data","type":"nominal"}`) {
		t.Errorf("chart %s", got)
	}

	// Each bars body is a valid t-bars block.
	raw, err := fs.ReadFile(elements.FS(), "elements@1/t-bars.schema.json")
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
	for _, blk := range blocks[1:3] {
		var v any
		if err := json.Unmarshal(blk.Body, &v); err != nil {
			t.Fatal(err)
		}
		if err := res.Validate(v); err != nil {
			t.Errorf("#%s: %v", blk.ID, err)
		}
	}

	// A job define still wins over the house partial.
	b.template = []byte(`{{define "bars"}}
MY BARS {{.title}}
{{end}}` + healthTemplate)
	if out, err := b.renderJSON([]byte(healthData)); err != nil || !strings.Contains(string(out.Markdown), "MY BARS Stages") || strings.Contains(string(out.Markdown), "t-bars") {
		t.Errorf("override %s %v", out.Markdown, err)
	}
}

func TestReportPartialErrors(t *testing.T) {
	t.Parallel()
	cases := []struct{ expr, want string }{
		{`{{barsJSON (dict "key" "v")}}`, "bars: rows is required"},
		{`{{barsJSON (dict "rows" (list))}}`, "bars: give key or series"},
		{`{{barsJSON (dict "rows" (list) "key" "v" "format" "#,##0")}}`, "bars: format must look like 0 or 0.0"},
		{`{{barsJSON (dict "rows" (list (dict "v" "x")) "key" "v")}}`, `bars: rows[0].v: "x" is not a number`},
		{`{{barsJSON (dict "rows" (list) "key" "v" "tones" (list 1))}}`, "bars: tones must be a list of two numbers"},
		{`{{barsJSON (dict "rows" (list) "key" "v" "band" (dict "from" 1))}}`, "bars: band needs from and to"},
		{`{{barsJSON (dict "rows" (list) "series" (list (dict "name" "a")))}}`, "bars: series[0] needs a key"},
		{`{{chartJSON (dict "spec" (dict "x" 1))}}`, "chart: spec.mark is required"},
		{`{{chartJSON (dict "spec" (dict "mark" "bar") "values" 3)}}`, "chart: values must be a list"},
		{`{{chartJSON (dict "spec" (dict "mark" "bar") "height" 10)}}`, "chart: height 10 must be a number from 40 to 2000"},
		{`{{pluck 3 "a"}}`, "pluck: 3 is not a list"},
	}
	for _, c := range cases {
		err := template.Must(newReportTemplate("t", "en-US").Parse(c.expr)).Execute(&bytes.Buffer{}, nil)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v, want %q", c.expr, err, c.want)
		}
	}
	var buf bytes.Buffer
	expr := `{{json (pluck (list (dict "a" (dict "b" 1)) (dict "c" 2) 5) "a.b")}} {{chartJSON (dict "spec" (dict "mark" "bar" "title" "Mine" "x" (dict "field" "d" "type" "temporal")) "title" "Other")}}`
	if err := template.Must(newReportTemplate("t", "en-US").Parse(expr)).Execute(&buf, nil); err != nil ||
		buf.String() != `[1,null,null] {"mark":"bar","title":"Mine","x":{"field":"d","type":"temporal"}}` {
		t.Errorf("pluck and chart: %s %v", buf.String(), err)
	}
}


func carBundle(tmpl, data string) *ReportTemplate {
	return &ReportTemplate{spec: ReportSpec{Template: DefaultReportTemplate, Schema: ReportSchema, Data: ReportData, Locale: "pt-BR"},
		template: []byte(tmpl), schema: []byte(carSchema), data: []byte(data)}
}

// renderJSON is the test form of Render: it parses the JSON data first.
func (t *ReportTemplate) renderJSON(raw []byte) (ReportOutput, error) {
	var data any
	if err := json.Unmarshal(raw, &data); err != nil {
		return ReportOutput{}, err
	}
	return t.renderValue(data, "data")
}
