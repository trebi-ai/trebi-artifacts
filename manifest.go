package artifacts

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"mime"
	"net/http"
	"net/mail"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/robfig/cron/v3"
	"golang.org/x/text/language"
)

// ManifestPath is the path of the manifest in a bundle.
const ManifestPath = "trebi.json"

const (
	maxPathBytes = 256
	// reservedPrefix is the path of the library mount. A bundle never holds it.
	reservedPrefix = "_t/"
)

// AppSchema is the schema of an app description in trebi.json. A manifest
// with it describes an app: a page with its own tools, service, and data.
const AppSchema = "trebi-app/1"

// Manifest is the parsed trebi.json of a bundle. The connectors capability
// and the dataset sources name the operations that need the access of the
// user (see RequiredOps). The db capability names the collections of the
// page. Params are the values that a person can change; a dataset source
// takes them as "{param.x}". Trebi stores the other capabilities and does not
// use them yet. Icon is the path of the picture of the tab of the host page.
// With the schema AppSchema, the manifest is an app description: Kind, Title,
// and Description name it, and Runtime, Tools, Service, Data, Access, Skill,
// Secrets, Records, Views, Design, Schedules, Reminders,
// and On stay raw. Only trebi reads the app
// blocks. An app with views needs no entry: Trebi then shows the views page.
type Manifest struct {
	Schema       string                     `json:"schema,omitempty"`
	Type         Kind                       `json:"type"`
	Kind         Kind                       `json:"kind,omitempty"`
	Title        string                     `json:"title,omitempty"`
	Description  string                     `json:"description,omitempty"`
	Design       json.RawMessage            `json:"design,omitempty"`
	Entry        string                     `json:"entry"`
	Elements     string                     `json:"elements,omitempty"`
	Capabilities map[string]json.RawMessage `json:"capabilities,omitempty"`
	Datasets     map[string]json.RawMessage `json:"datasets,omitempty"`
	Params       json.RawMessage            `json:"params,omitempty"`
	Report       *ReportSpec                `json:"report,omitempty"`
	Icon         string                     `json:"icon,omitempty"`
	Runtime      json.RawMessage            `json:"runtime,omitempty"`
	Tools        json.RawMessage            `json:"tools,omitempty"`
	Service      json.RawMessage            `json:"service,omitempty"`
	Data         json.RawMessage            `json:"data,omitempty"`
	Access       string                     `json:"access,omitempty"`
	Skill        string                     `json:"skill,omitempty"`
	Secrets      json.RawMessage            `json:"secrets,omitempty"`
	Records      json.RawMessage            `json:"records,omitempty"`
	Views        json.RawMessage            `json:"views,omitempty"`
	Schedules    json.RawMessage            `json:"schedules,omitempty"`
	Reminders    json.RawMessage            `json:"reminders,omitempty"`
	On           json.RawMessage            `json:"on,omitempty"`
}

// appKeys are the keys that only an app description uses.
//
//nolint:gochecknoglobals // static table, never mutated
var appKeys = []string{"kind", "title", "description", "design", "runtime", "tools", "service", "data", "access", "skill", "secrets", "records", "views", "schedules", "reminders", "on"}

// appCapabilityKeys are the capabilities that an app description can declare.
//
//nolint:gochecknoglobals // static table, never mutated
var appCapabilityKeys = []string{"connectors", "ask", "db", "chat", "notify"}

// pageKeys are the keys of a page manifest that an app description refuses.
// The value is the message of the field error.
//
//nolint:gochecknoglobals // static table, never mutated
var pageKeys = map[string]string{
	"type": "use kind in trebi-app/1", "report": "not in trebi-app/1", "datasets": "not in trebi-app/1",
	"params": "not in trebi-app/1", "elements": "not in trebi-app/1",
}

// maxTitleRunes is the length of the title of an app description.
const maxTitleRunes = 80

var elementsRE = regexp.MustCompile(`^[0-9]+$`)

// iconRE is the end of the path of the icon of a manifest.
var iconRE = regexp.MustCompile(`\.(png|svg|ico|webp)$`)

// capabilityKeys is the set of keys that a manifest can use under capabilities.
//
//nolint:gochecknoglobals // static table, never mutated
var capabilityKeys = []string{"data", "connectors", "db", "ask", "downloads", "assets", "comments", "user", "window", "files", "room", "speech", "chat", "notify"}

// ParseManifest reads and checks a trebi.json. A missing type means app. An
// app description (schema trebi-app/1) sets Type to app and keeps its app
// blocks raw.
func ParseManifest(data []byte) (*Manifest, []FieldError) {
	var m Manifest
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&m); err != nil {
		return nil, []FieldError{{Field: "manifest", Message: "is not valid: " + err.Error()}}
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil, []FieldError{{Field: "manifest", Message: "has text after the object"}}
	}
	// The keys that the manifest sets tell an absent block from an empty one.
	var keys map[string]json.RawMessage
	_ = json.Unmarshal(data, &keys)
	set := func(key string) bool { return isSet(keys[key]) }
	var errs []FieldError
	app := false
	switch m.Schema {
	case "":
		for _, key := range appKeys {
			if set(key) {
				errs = append(errs, FieldError{Field: "manifest." + key, Message: `needs "schema": "` + AppSchema + `"`})
			}
		}
	case AppSchema:
		app = true
		if m.Kind != KindApp {
			errs = append(errs, FieldError{Field: "manifest.kind", Message: "must be app in trebi-app/1"})
		}
		m.Type = KindApp
		switch {
		case m.Title == "":
			errs = append(errs, FieldError{Field: "manifest.title", Message: "is required"})
		case utf8.RuneCountInString(m.Title) > maxTitleRunes:
			errs = append(errs, FieldError{Field: "manifest.title", Message: fmt.Sprintf("must be 1 to %d characters", maxTitleRunes)})
		}
		for key, msg := range pageKeys {
			if set(key) {
				errs = append(errs, FieldError{Field: "manifest." + key, Message: msg})
			}
		}
		if set("records") && m.Records[0] != '{' {
			errs = append(errs, FieldError{Field: "manifest.records", Message: "must be an object of record types"})
		}
		if set("views") && json.Unmarshal(m.Views, new([]json.RawMessage)) != nil {
			errs = append(errs, FieldError{Field: "manifest.views", Message: "must be a list of views"})
		}
		// The page-only blocks give no second error.
		m.Elements, m.Datasets, m.Params, m.Report = "", nil, nil, nil
	default:
		errs = append(errs, FieldError{Field: "manifest.schema", Message: fmt.Sprintf("unknown schema %q; use %s", m.Schema, AppSchema)})
	}
	if m.Type == "" {
		m.Type = KindApp
	}
	switch m.Type {
	case KindApp:
	case KindDoc:
		if m.Entry == "" {
			m.Entry = DocEntry
		} else if !strings.HasSuffix(m.Entry, ".md") {
			errs = append(errs, FieldError{Field: "manifest.entry", Message: fmt.Sprintf("%q must be a .md file for a doc", m.Entry)})
		}
	case KindCanvas:
		if m.Entry == "" {
			m.Entry = CanvasEntry
		} else if !strings.HasSuffix(m.Entry, ".json") {
			errs = append(errs, FieldError{Field: "manifest.entry", Message: fmt.Sprintf("%q must be a .json file for a canvas", m.Entry)})
		}
	default:
		errs = append(errs, FieldError{Field: "manifest.type", Message: fmt.Sprintf("unknown type %q; use app, doc, or canvas", m.Type)})
	}
	if m.Entry == "" {
		if !app || !m.hasViews() {
			errs = append(errs, FieldError{Field: "manifest.entry", Message: "is required"})
		}
	} else if msg := pathProblem(m.Entry); msg != "" {
		errs = append(errs, FieldError{Field: "manifest.entry", Message: fmt.Sprintf("%q %s", m.Entry, msg)})
	}
	if m.Elements != "" && !elementsRE.MatchString(m.Elements) {
		errs = append(errs, FieldError{Field: "manifest.elements", Message: "must be a major version number such as 1"})
	}
	if m.Icon != "" {
		if msg := pathProblem(m.Icon); msg != "" {
			errs = append(errs, FieldError{Field: "manifest.icon", Message: fmt.Sprintf("%q %s", m.Icon, msg)})
		} else if !iconRE.MatchString(m.Icon) {
			errs = append(errs, FieldError{Field: "manifest.icon", Message: fmt.Sprintf("%q must be a .png, .svg, .ico, or .webp file", m.Icon)})
		}
	}
	for key := range m.Capabilities {
		// Only an app has a chat and notices.
		if !slices.Contains(capabilityKeys, key) || (!app && (key == string(CapChat) || key == "notify")) {
			errs = append(errs, FieldError{Field: "manifest.capabilities." + key, Message: "unknown capability"})
			continue
		}
		if app && !slices.Contains(appCapabilityKeys, key) {
			errs = append(errs, FieldError{Field: "manifest.capabilities." + key, Message: "not in trebi-app/1"})
		}
	}
	if app {
		errs = append(errs, m.appAsk()...)
		errs = append(errs, m.appChat()...)
	}
	_, opErrs := m.ops()
	errs = append(errs, opErrs...)
	_, colErrs := m.collections()
	errs = append(errs, colErrs...)
	specs, dsErrs := m.datasets()
	errs = append(errs, dsErrs...)
	params, paramErrs := m.params()
	errs = append(errs, paramErrs...)
	errs = append(errs, checkSourceRefs(specs, params)...)
	errs = append(errs, m.checkReport()...)
	slices.SortFunc(errs, func(a, b FieldError) int { return strings.Compare(a.Field, b.Field) })
	if len(errs) > 0 {
		return nil, errs
	}
	return &m, nil
}

// isSet reports whether a raw JSON value is present and is not null.
func isSet(raw json.RawMessage) bool {
	return len(raw) > 0 && !bytes.Equal(bytes.TrimSpace(raw), []byte("null"))
}

// appAsk reads the ask capability of an app description. It must be a JSON
// boolean. False leaves Capabilities, and true becomes an empty object, so
// the page bridge and Check see the set of a page manifest.
func (m *Manifest) appAsk() []FieldError {
	raw, ok := m.Capabilities[string(CapAsk)]
	if !ok {
		return nil
	}
	var b bool
	if json.Unmarshal(raw, &b) != nil {
		return []FieldError{{Field: "manifest.capabilities.ask", Message: "must be true or false"}}
	}
	if !b {
		delete(m.Capabilities, string(CapAsk))
		return nil
	}
	m.Capabilities[string(CapAsk)] = json.RawMessage(`{}`)
	return nil
}

// appChat checks that the chat capability is an object. Trebi checks its fields.
func (m *Manifest) appChat() []FieldError {
	raw, ok := m.Capabilities[string(CapChat)]
	if !ok {
		return nil
	}
	var obj map[string]json.RawMessage
	if json.Unmarshal(raw, &obj) != nil || obj == nil {
		return []FieldError{{Field: "manifest.capabilities.chat", Message: "must be an object"}}
	}
	return nil
}

// ReportSpec is the report block of a doc. The daemon fills Template with
// the data at Data, checks the data against Schema, and stores the result as
// the entry of the version. ParseManifest sets the defaults.
type ReportSpec struct {
	Template string   `json:"template,omitempty"`
	Schema   string   `json:"schema,omitempty"`
	Data     string   `json:"data,omitempty"`
	Example  string   `json:"example,omitempty"`
	Subject  string   `json:"subject,omitempty"`
	To       []string `json:"to,omitempty"`
	Locale   string   `json:"locale,omitempty"`
	Theme    *Theme   `json:"theme,omitempty"`
}

// Theme changes the house style of a report page or a mail. An empty field
// keeps the house value. The YAML and JSON shape is the one of Trebi's
// job.StyleYAML.
type Theme struct {
	Accent string `yaml:"accent,omitempty" json:"accent,omitempty"` // #rgb or #rrggbb
	Logo   string `yaml:"logo,omitempty" json:"logo,omitempty"`     // https URL of an image
	Footer string `yaml:"footer,omitempty" json:"footer,omitempty"` // one line of plain text
	// Palette, Font, and Radius set the series colors, the font family, and
	// the corner radius of a report page and mail.
	Palette []string `yaml:"palette,omitempty" json:"palette,omitempty"`
	Font    string   `yaml:"font,omitempty" json:"font,omitempty"`
	Radius  *int     `yaml:"radius,omitempty" json:"radius,omitempty"`
}

var (
	hexColor   = regexp.MustCompile(`^#(?:[0-9a-fA-F]{3}){1,2}$`)
	fontFamily = regexp.MustCompile(`^[A-Za-z0-9 -]{1,64}$`) // no quotes: the value goes into CSS as is
)

// Validate checks the values of a theme. A message names the field.
func (t Theme) Validate() error {
	if t.Accent != "" && !hexColor.MatchString(t.Accent) {
		return fmt.Errorf("accent %q must be a color such as #2563eb", t.Accent)
	}
	if t.Logo != "" {
		u, err := url.Parse(t.Logo)
		if err != nil || u.Scheme != "https" || u.Host == "" {
			return fmt.Errorf("logo must be an https URL")
		}
	}
	if len(t.Footer) > 200 || strings.ContainsAny(t.Footer, "\r\n") {
		return fmt.Errorf("footer must be one line of at most 200 characters")
	}
	if len(t.Palette) > 8 {
		return fmt.Errorf("palette has %d colors; the maximum is 8", len(t.Palette))
	}
	for _, c := range t.Palette {
		if !hexColor.MatchString(c) {
			return fmt.Errorf("palette color %q must be a color such as #2563eb", c)
		}
	}
	if t.Font != "" && !fontFamily.MatchString(t.Font) {
		return fmt.Errorf("font %q must be one font family name of letters, digits, spaces, and hyphens", t.Font)
	}
	if t.Radius != nil && (*t.Radius < 0 || *t.Radius > 24) {
		return fmt.Errorf("radius %d must be from 0 to 24", *t.Radius)
	}
	return nil
}

// Default paths and locale of a report.
const (
	DefaultReportTemplate = "report.md.tmpl"
	ReportSchema          = "schema.json"
	ReportData            = "data.json"
	ReportLocale          = "en-US"
)

const reportField = "manifest.report"

// checkReport checks the report block and sets its defaults.
func (m *Manifest) checkReport() []FieldError {
	r := m.Report
	if r == nil {
		return nil
	}
	var errs []FieldError
	if m.Type != KindDoc {
		errs = append(errs, FieldError{Field: reportField, Message: "a report must be a doc; set type to doc"})
	}
	r.Template, r.Schema, r.Data = cmp.Or(r.Template, DefaultReportTemplate), cmp.Or(r.Schema, ReportSchema), cmp.Or(r.Data, ReportData)
	r.Locale = cmp.Or(r.Locale, ReportLocale)
	seen := map[string]string{m.Entry: "entry", ManifestPath: "manifest"}
	for _, f := range []struct{ key, path string }{{"template", r.Template}, {"schema", r.Schema}, {"data", r.Data}, {"example", r.Example}} {
		if f.path == "" {
			continue
		}
		field := reportField + "." + f.key
		if msg := pathProblem(f.path); msg != "" {
			errs = append(errs, FieldError{Field: field, Message: fmt.Sprintf("%q %s", f.path, msg)})
			continue
		}
		if other, ok := seen[f.path]; ok {
			errs = append(errs, FieldError{Field: field, Message: fmt.Sprintf("%q is also the %s; use another path", f.path, other)})
			continue
		}
		seen[f.path] = f.key
	}
	if _, err := language.Parse(r.Locale); err != nil {
		errs = append(errs, FieldError{Field: reportField + ".locale", Message: fmt.Sprintf("%q is not a locale such as en-US or pt-BR", r.Locale)})
	} else if r.Subject != "" {
		if _, err := newReportTemplate("subject", r.Locale).Parse(r.Subject); err != nil {
			errs = append(errs, FieldError{Field: reportField + ".subject", Message: templateMessage(err)})
		}
	}
	for _, to := range r.To {
		if _, err := mail.ParseAddress(to); err != nil {
			errs = append(errs, FieldError{Field: reportField + ".to", Message: fmt.Sprintf("%q is not an email address", to)})
		}
	}
	if r.Theme != nil {
		if err := r.Theme.Validate(); err != nil {
			errs = append(errs, FieldError{Field: reportField + ".theme", Message: err.Error()})
		}
	}
	return errs
}

// ParseRefresh checks the refresh schedule of a dataset: "@every <duration>"
// or a 5-field cron. A message names each bad input.
func ParseRefresh(spec string) error {
	if d, ok := strings.CutPrefix(spec, "@every "); ok {
		v, err := time.ParseDuration(d)
		if err != nil || v < time.Minute {
			return fmt.Errorf("%q: every needs a duration of 1m or more, such as 24h", d)
		}
		return nil
	}
	if _, err := cron.NewParser(cron.Minute | cron.Hour | cron.Dom | cron.Month | cron.Dow).Parse(spec); err != nil {
		return fmt.Errorf("%q: %w", spec, err)
	}
	return nil
}

// Scopes of a db collection. A shared collection has one set of documents.
// A viewer collection has one set for each viewer.
const (
	ScopeShared = "shared"
	ScopeViewer = "viewer"
)

const dbField = "manifest.capabilities.db"

var collectionRE = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,63}$`)

// collections reads the db capability: the name and the scope of each
// declared collection.
func (m *Manifest) collections() (map[string]string, []FieldError) {
	raw, ok := m.Capabilities[string(CapDB)]
	if !ok {
		return nil, nil
	}
	var spec struct {
		Collections map[string]struct {
			Scope string `json:"scope"`
		} `json:"collections"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&spec); err != nil {
		return nil, []FieldError{{Field: dbField, Message: "must be an object with collections"}}
	}
	var errs []FieldError
	out := map[string]string{}
	for name, c := range spec.Collections {
		field := dbField + ".collections." + name
		if !collectionRE.MatchString(name) {
			errs = append(errs, FieldError{Field: field, Message: "must start with a letter and use a to z, 0 to 9, _ and - (64 characters at most)"})
			continue
		}
		switch c.Scope {
		case "", ScopeShared:
			out[name] = ScopeShared
		case ScopeViewer:
			out[name] = ScopeViewer
		default:
			errs = append(errs, FieldError{Field: field + ".scope", Message: fmt.Sprintf("must be %s or %s", ScopeShared, ScopeViewer)})
		}
	}
	return out, errs
}

var datasetNameRE = regexp.MustCompile(`^[a-z][a-z0-9_]{0,31}$`)

// DatasetSource is the read operation that fills a dataset. Input can name
// params as "{param.x}".
type DatasetSource struct {
	Connection string         `json:"connection"`
	Operation  string         `json:"operation"`
	Input      map[string]any `json:"input,omitempty"`
}

// DatasetSpec is one entry of datasets in trebi.json. Refresh is a schedule:
// "@every 1h" or a 5-field cron. Columns maps a column name to its declared
// type. Sort and Partition name a column. Write lets the page append rows.
type DatasetSpec struct {
	Source    *DatasetSource    `json:"source,omitempty"`
	Refresh   string            `json:"refresh,omitempty"`
	Write     bool              `json:"write,omitempty"`
	Columns   map[string]string `json:"columns,omitempty"`
	Sort      string            `json:"sort,omitempty"`
	Partition string            `json:"partition,omitempty"`
}

// datasets reads the dataset entries. Unknown keys stay unused. A source that
// is not an object is not a connection source and stays out of the spec.
func (m *Manifest) datasets() (map[string]DatasetSpec, []FieldError) {
	out := map[string]DatasetSpec{}
	var errs []FieldError
	for _, name := range slices.Sorted(maps.Keys(m.Datasets)) {
		field := "manifest.datasets." + name
		if !datasetNameRE.MatchString(name) {
			errs = append(errs, FieldError{Field: field, Message: "must start with a letter and use a to z, 0 to 9 and _ (32 characters at most)"})
			continue
		}
		var raw struct {
			Source json.RawMessage `json:"source"`
			DatasetSpec
		}
		if err := json.Unmarshal(m.Datasets[name], &raw); err != nil {
			errs = append(errs, FieldError{Field: field, Message: "must be an object with source, refresh, write, columns, sort and partition"})
			continue
		}
		spec := raw.DatasetSpec
		spec.Source = nil
		if len(raw.Source) > 0 && raw.Source[0] == '{' {
			var src DatasetSource
			if err := json.Unmarshal(raw.Source, &src); err == nil && src.Connection != "" && src.Operation != "" {
				spec.Source = &src
			}
		}
		if spec.Refresh != "" {
			if err := ParseRefresh(spec.Refresh); err != nil {
				errs = append(errs, FieldError{Field: field + ".refresh", Message: err.Error()})
			}
		}
		for col, typ := range spec.Columns {
			if _, err := ParseColumnType(typ); err != nil {
				errs = append(errs, FieldError{Field: field + ".columns." + col, Message: err.Error()})
			}
		}
		out[name] = spec
	}
	return out, errs
}

// Param is one value that a person can change on a page. A dataset source
// reads it as "{param.<name>}".
type Param struct {
	Name    string            `json:"name"`
	Label   string            `json:"label,omitempty"`
	Type    string            `json:"type"`
	Options []string          `json:"options,omitempty"` // enum
	Values  map[string]string `json:"values,omitempty"`  // enum option → source value; default the option
	Default string            `json:"default,omitempty"` // an enum without one starts at its first option
}

// initial is the input of p when the person gives none.
func (p Param) initial() string {
	if p.Default == "" && p.Type == ParamEnum && len(p.Options) > 0 {
		return p.Options[0]
	}
	return p.Default
}

// Param types.
const (
	ParamEnum   = "enum"
	ParamDate   = "date"
	ParamNumber = "number"
)

var paramRefRE = regexp.MustCompile(`^\{param\.([a-z][a-z0-9_]{0,31})\}$`)

const paramsField = "manifest.params"

// params reads and checks the params entry.
func (m *Manifest) params() ([]Param, []FieldError) {
	if len(m.Params) == 0 {
		return nil, nil
	}
	var out []Param
	dec := json.NewDecoder(bytes.NewReader(m.Params))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&out); err != nil {
		return nil, []FieldError{{Field: paramsField, Message: "must be a list of params with name, label, type, options, values and default"}}
	}
	var errs []FieldError
	seen := map[string]bool{}
	for i, p := range out {
		f := fmt.Sprintf("%s[%d]", paramsField, i)
		if !datasetNameRE.MatchString(p.Name) || seen[p.Name] {
			errs = append(errs, FieldError{Field: f + ".name", Message: fmt.Sprintf("must match %s and be unique", datasetNameRE)})
		}
		seen[p.Name] = true
		errs = append(errs, p.check(f)...)
	}
	return out, errs
}

func (p Param) check(f string) []FieldError {
	var errs []FieldError
	switch p.Type {
	case ParamEnum:
		if len(p.Options) == 0 {
			errs = append(errs, FieldError{Field: f + ".options", Message: "an enum needs at least one option"})
		}
		for k := range p.Values {
			if !slices.Contains(p.Options, k) {
				errs = append(errs, FieldError{Field: f + ".values", Message: fmt.Sprintf("%q is not an option", k)})
			}
		}
	case ParamDate, ParamNumber:
	default:
		errs = append(errs, FieldError{Field: f + ".type", Message: "must be enum, date, or number"})
	}
	if p.Default != "" {
		if _, err := p.value(p.Default); err != nil {
			errs = append(errs, FieldError{Field: f + ".default", Message: err.Error()})
		}
	}
	return errs
}

// value checks one input of p and returns the text that goes to a source.
func (p Param) value(in string) (string, error) {
	switch p.Type {
	case ParamEnum:
		if !slices.Contains(p.Options, in) {
			return "", fmt.Errorf("%q is not one of %s", in, strings.Join(p.Options, ", "))
		}
		if v, ok := p.Values[in]; ok {
			return v, nil
		}
		return in, nil
	case ParamDate:
		if _, err := time.Parse(time.DateOnly, in); err != nil {
			return "", fmt.Errorf("%q is not a date such as 2026-10-10", in)
		}
	case ParamNumber:
		if _, err := strconv.ParseFloat(in, 64); err != nil {
			return "", fmt.Errorf("%q is not a number", in)
		}
	}
	return in, nil
}

// paramInputs merges the inputs of the user over the defaults and checks them.
// given maps each param to its input; values maps it to the source value.
func paramInputs(params []Param, in map[string]string) (given, values map[string]string, err error) {
	given, values = map[string]string{}, map[string]string{}
	for k := range in {
		if !slices.ContainsFunc(params, func(p Param) bool { return p.Name == k }) {
			return nil, nil, invalid("inputs", "unknown parameter %s", k)
		}
	}
	for _, p := range params {
		v := p.initial()
		if x, ok := in[p.Name]; ok {
			v = x
		}
		sv, err := p.value(v)
		if err != nil {
			return nil, nil, invalid("inputs."+p.Name, "%v", err)
		}
		given[p.Name], values[p.Name] = v, sv
	}
	return given, values, nil
}

// checkSourceRefs finds a {param.x} in a dataset source that is not a whole
// value or names no param.
func checkSourceRefs(specs map[string]DatasetSpec, params []Param) []FieldError {
	names := map[string]bool{}
	for _, p := range params {
		names[p.Name] = true
	}
	var errs []FieldError
	for _, name := range slices.Sorted(maps.Keys(specs)) {
		if src := specs[name].Source; src != nil {
			if msg := checkRefs(src.Input, names); msg != "" {
				errs = append(errs, FieldError{Field: "manifest.datasets." + name + ".source.input", Message: msg})
			}
		}
	}
	return errs
}

// checkRefs finds a {param.x} that is not a whole value or names no param.
func checkRefs(v any, params map[string]bool) string {
	switch t := v.(type) {
	case string:
		if m := paramRefRE.FindStringSubmatch(t); m != nil {
			if !params[m[1]] {
				return "unknown parameter " + m[1]
			}
			return ""
		}
		if strings.Contains(t, "{param.") {
			return "a parameter must be a whole value, such as \"{param.period}\""
		}
	case map[string]any:
		for _, k := range slices.Sorted(maps.Keys(t)) {
			if msg := checkRefs(t[k], params); msg != "" {
				return msg
			}
		}
	case []any:
		for _, x := range t {
			if msg := checkRefs(x, params); msg != "" {
				return msg
			}
		}
	}
	return ""
}

// hasViews reports a list of views that is not empty.
func (m *Manifest) hasViews() bool {
	var views []json.RawMessage
	return json.Unmarshal(m.Views, &views) == nil && len(views) > 0
}

// resolveEntry finds the entry of a bundle. The manifest names it. An app
// with views and no entry has the entry "". Without a manifest the entry is the only file, else index.html.
func resolveEntry(m *Manifest, paths []string) (string, []FieldError) {
	if m != nil {
		if m.Entry == "" {
			if m.Schema == AppSchema && m.hasViews() {
				return "", nil
			}
			return "", []FieldError{{Field: "manifest.entry", Message: "is required"}}
		}
		if !slices.Contains(paths, m.Entry) {
			return "", []FieldError{{Field: "manifest.entry", Message: fmt.Sprintf("file %s is not in the bundle", m.Entry)}}
		}
		return m.Entry, nil
	}
	switch {
	case len(paths) == 1:
		return paths[0], nil
	case slices.Contains(paths, "index.html"):
		return "index.html", nil
	case len(paths) == 0:
		return "", []FieldError{{Field: "files", Message: "is required"}}
	}
	return "", []FieldError{{Field: "files", Message: "a bundle of several files needs index.html; add trebi.json with entry"}}
}

// checkPaths checks the file paths of one version.
func checkPaths(paths []string) []FieldError {
	var errs []FieldError
	seen := map[string]string{}
	for _, p := range paths {
		if msg := pathProblem(p); msg != "" {
			errs = append(errs, FieldError{Field: "path", Message: fmt.Sprintf("%q %s", p, msg)})
			continue
		}
		lower := strings.ToLower(p)
		if other, ok := seen[lower]; ok && other != p {
			errs = append(errs, FieldError{Field: "path", Message: fmt.Sprintf("%q and %q differ only by case", other, p)})
		}
		seen[lower] = p
	}
	return errs
}

func pathProblem(p string) string {
	switch {
	case p == "":
		return "is empty"
	case len(p) > maxPathBytes:
		return fmt.Sprintf("is longer than %d bytes", maxPathBytes)
	case strings.ContainsRune(p, 0):
		return "has a NUL byte"
	case strings.Contains(p, `\`):
		return `has a backslash; use "/"`
	case strings.HasPrefix(p, "/"):
		return "must be relative"
	case strings.HasPrefix(p, reservedPrefix):
		return "uses the reserved folder _t/"
	case strings.HasPrefix(p, buildFolder):
		return "uses the reserved folder " + buildFolder
	}
	for _, seg := range strings.Split(p, "/") {
		if seg == "" || seg == "." || seg == ".." {
			return "must be a clean relative path"
		}
	}
	return ""
}

// fileMIME is the content type of one bundle file. A browser refuses to run
// a script with a wrong type under nosniff, so scripts and styles come first.
func fileMIME(p string, head []byte) string {
	ext := strings.ToLower(path.Ext(p))
	switch ext {
	case ".js", ".mjs", ".cjs":
		return "text/javascript"
	case ".css":
		return "text/css"
	case ".wasm":
		return "application/wasm"
	case ".woff2":
		return "font/woff2"
	case ".json":
		return "application/json"
	}
	if km, ok := extKinds[ext]; ok {
		return km.mime
	}
	if codeExt[ext] {
		return "text/plain; charset=utf-8"
	}
	if t := mime.TypeByExtension(ext); t != "" {
		return t
	}
	return http.DetectContentType(head)
}

// ColumnType is the type of a dataset column: string, int64, float64, bool,
// date, timestamp, or decimal(p,s) with p up to 18.
type ColumnType string

// Column types.
const (
	TypeString    ColumnType = "string"
	TypeInt64     ColumnType = "int64"
	TypeFloat64   ColumnType = "float64"
	TypeBool      ColumnType = "bool"
	TypeDate      ColumnType = "date"
	TypeTimestamp ColumnType = "timestamp"
)

const maxDecimalWidth = 18

var decimalRE = regexp.MustCompile(`^decimal\((\d+),\s*(\d+)\)$`)

// ParseColumnType returns the canonical form of a declared type.
func ParseColumnType(s string) (ColumnType, error) {
	t := ColumnType(strings.ToLower(strings.TrimSpace(s)))
	switch t {
	case TypeString, TypeInt64, TypeFloat64, TypeBool, TypeDate, TypeTimestamp:
		return t, nil
	}
	if m := decimalRE.FindStringSubmatch(string(t)); m != nil {
		p, _ := strconv.Atoi(m[1])
		sc, _ := strconv.Atoi(m[2])
		if p < 1 || p > maxDecimalWidth || sc > p {
			return "", fmt.Errorf("decimal needs 1 <= scale <= precision <= %d", maxDecimalWidth)
		}
		return ColumnType(fmt.Sprintf("decimal(%d,%d)", p, sc)), nil
	}
	return "", fmt.Errorf("unknown type %q", s)
}

// DatasetSpecs lists the dataset entries of the manifest, by name.
func (m *Manifest) DatasetSpecs() []DatasetSpec {
	specs, _ := m.datasets()
	out := make([]DatasetSpec, 0, len(specs))
	for _, name := range slices.Sorted(maps.Keys(specs)) {
		out = append(out, specs[name])
	}
	return out
}

// ParamList lists the params of the manifest.
func (m *Manifest) ParamList() []Param {
	ps, _ := m.params()
	return ps
}

// Collections lists the names of the collections of the db capability.
func (m *Manifest) Collections() []string {
	cols, _ := m.collections()
	return slices.Sorted(maps.Keys(cols))
}

// ConnectorOps lists the operations of the connectors lists, each one once.
// Write is true for an operation in the write list only.
func (m *Manifest) ConnectorOps() []OpRef {
	return m.connectorOps()
}

// ConnectorOp reports whether the read list and the write list name op.
func (m *Manifest) ConnectorOp(op OpRef) (read, write bool) {
	return m.connectorOp(op)
}

// ResolveEntry finds the entry of a bundle. The manifest names it. Without
// a manifest the entry is the only file, else index.html.
func ResolveEntry(files []string, m *Manifest) (string, error) {
	entry, errs := resolveEntry(m, files)
	if len(errs) > 0 {
		return "", &InvalidError{Fields: errs}
	}
	return entry, nil
}

// CheckPaths checks the file paths of one version.
func CheckPaths(files []string) []FieldError {
	return checkPaths(files)
}

// FileMIME is the content type of one bundle file.
func FileMIME(path string) string {
	return fileMIME(path, nil)
}

// ParamInputs merges the inputs of the user over the defaults and checks
// them. given maps each param to its input; values maps it to the source
// value.
func ParamInputs(params []Param, in map[string]string) (given, values map[string]string, err error) {
	return paramInputs(params, in)
}

// Ops lists the operations that the manifest names: the read and write
// lists of the connectors capability, then the dataset sources, which are
// reads. A reference that is not valid is left out; ParseManifest reports it.
func (m *Manifest) Ops() []OpRef {
	return RequiredOps(*m)
}

// OpRef names one connection operation. Write is true for an operation that
// the page can use to change data.
type OpRef struct {
	Connection string `json:"connection"`
	Operation  string `json:"operation"`
	Write      bool   `json:"write"`
	field      string // the manifest field of the reference, for the errors of ops
}

// UnmarshalJSON reads {"connection","operation"} or the text "connection.operation".
func (o *OpRef) UnmarshalJSON(b []byte) error {
	var text string
	if json.Unmarshal(b, &text) == nil {
		conn, op, ok := strings.Cut(text, ".")
		if !ok || conn == "" || op == "" {
			return fmt.Errorf("%q must be connection.operation", text)
		}
		o.Connection, o.Operation = conn, op
		return nil
	}
	var obj struct {
		Connection string `json:"connection"`
		Operation  string `json:"operation"`
		Write      bool   `json:"write"`
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&obj); err != nil {
		return errors.New("must be {connection, operation} or connection.operation")
	}
	if obj.Connection == "" || obj.Operation == "" {
		return errors.New("needs connection and operation")
	}
	o.Connection, o.Operation, o.Write = obj.Connection, obj.Operation, obj.Write
	return nil
}

// Key is the name of the operation: connection.operation.
func (o OpRef) Key() string { return o.Connection + "." + o.Operation }

func (o OpRef) key() string { return o.Key() }

// RequiredOps lists the operations that a manifest names: the read and write
// lists of the connectors capability, then the dataset sources, which are
// reads. A reference that is not valid is left out; ParseManifest reports it.
func RequiredOps(m Manifest) []OpRef {
	ops, _ := m.ops()
	return ops
}

// ops reads the connectors capability and the dataset sources.
func (m *Manifest) ops() ([]OpRef, []FieldError) {
	var out []OpRef
	var errs []FieldError
	if raw, ok := m.Capabilities["connectors"]; ok {
		var lists map[string][]json.RawMessage
		if err := json.Unmarshal(raw, &lists); err != nil {
			errs = append(errs, FieldError{Field: "manifest.capabilities.connectors", Message: "must be an object with read and write lists"})
		}
		for _, kind := range []string{"read", "write"} {
			for i, item := range lists[kind] {
				field := fmt.Sprintf("manifest.capabilities.connectors.%s[%d]", kind, i)
				var op OpRef
				if err := json.Unmarshal(item, &op); err != nil {
					errs = append(errs, FieldError{Field: field, Message: err.Error()})
					continue
				}
				op.Write, op.field = kind == "write", field
				out = append(out, op)
			}
		}
		for kind := range lists {
			if kind != "read" && kind != "write" {
				errs = append(errs, FieldError{Field: "manifest.capabilities.connectors." + kind, Message: "must be read or write"})
			}
		}
	}
	for _, name := range slices.Sorted(maps.Keys(m.Datasets)) {
		var ds struct {
			Source json.RawMessage `json:"source"`
		}
		if json.Unmarshal(m.Datasets[name], &ds) != nil || len(ds.Source) == 0 || ds.Source[0] != '{' {
			continue
		}
		var src map[string]any
		if err := json.Unmarshal(ds.Source, &src); err != nil || src["connection"] == nil || src["operation"] == nil {
			continue
		}
		field := "manifest.datasets." + name + ".source"
		delete(src, "input") // the input binds at a refresh
		flat, _ := json.Marshal(src)
		var op OpRef
		if err := json.Unmarshal(flat, &op); err != nil {
			errs = append(errs, FieldError{Field: field, Message: err.Error()})
			continue
		}
		op.Write, op.field = false, field
		out = append(out, op)
	}
	slices.SortFunc(errs, func(a, b FieldError) int { return strings.Compare(a.Field, b.Field) })
	return out, errs
}

// connectorField is the prefix of the manifest fields of the connectors lists.
const connectorField = "manifest.capabilities.connectors."

// connectorOps lists the operations of the connectors lists, each one once.
// Write is true for an operation in the write list only.
func (m *Manifest) connectorOps() []OpRef {
	ops, _ := m.ops()
	var out []OpRef
	for _, op := range ops {
		if !strings.HasPrefix(op.field, connectorField) {
			continue
		}
		read, write := m.connectorOp(op)
		op.Write = write && !read
		if !slices.ContainsFunc(out, func(o OpRef) bool { return o.key() == op.key() }) {
			out = append(out, op)
		}
	}
	return out
}

// connectorOp reports whether the read list and the write list name op.
func (m *Manifest) connectorOp(op OpRef) (read, write bool) {
	ops, _ := m.ops()
	for _, o := range ops {
		if o.key() != op.key() || !strings.HasPrefix(o.field, connectorField) {
			continue
		}
		read, write = read || !o.Write, write || o.Write
	}
	return read, write
}
