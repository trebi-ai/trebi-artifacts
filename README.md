# trebi-artifacts

The page-host core of [Trebi](https://github.com/trebi-ai/trebi) artifacts, as a public Go module.

- `protocol.go` holds the wire types of `trebi-artifact/1`.
- `contract/` holds the fixtures and `CONTRACT.md` of the bridge.
- The Go files at the root hold the page host core: `Check` validates a bundle, `NewHost` serves its pages through sandboxed content links and the bridge routes, and `dirstore` keeps the versions in a folder.
- The CLI `trebi-artifacts` in `cli/` and `cmd/trebi-artifacts/`: `check <dir>`, `build <dir> --portable -o <out>`, `export <dir>`, `render <dir>`, `serve <dir>`, and `inspect <dir>`.
- `elements/` holds the page library: the runtime `trebi.js`, the `t-*` web components, the public host page (`host.html` with its module `host.js`), the React pack, the canvas and doc viewers, and the committed packs `elements@1`, `react@1`, and `ssr@1`.

A page loads the runtime from the host that serves it:

```html
<script type="module" src="/_t/elements@1/index.js"></script>
```

`trebi.js` sets `window.trebi`. A page asks for a capability with `trebi.use(name)`:

```js
const db = await trebi.use("db");
const note = await db?.get("notes", "deal-5521");
```

`use` returns `null` when the manifest of the page does not declare the capability. The capabilities are `data`, `connectors`, `db`, `ask`, `downloads`, `assets`, `comments`, and `user`.

The page talks to its host over the bridge `trebi-artifact/1`. The frames are in `contract/CONTRACT.md`. `trebi.js` tells the host with `page.ready` when the page is drawn: at the `load` event, or when the page calls `trebi.ready()` and its `<html>` has `data-trebi-ready="manual"`.

## The host page

A host shows an artifact at `/h/<cap>/`. That route serves `host.html` of the pack `elements@1`, and the server puts the config of the page as JSON at the marker `<!--trebi:host-->`, as `<script type="application/json" id="trebi-host">`. The host page frames the artifact page of `page` and speaks the bridge for it: it answers `hello` with `ready` from the config or from `bridge`, forwards requests, maps 202 to `held`, shows a dialog on 409 `confirm_required` and posts `<bridge>/confirm`, saves a download locally (a 64 MiB cap, a safe name, and 3 saves a minute before it asks), keeps the board of a canvas in `?board=`, sends `theme` events, and loads the frame again on each event of `reload`. With a change stream, the host page passes the names of the changed files to a canvas: a new board shows in place and the camera stays, while a plain page loads again at the same scroll. `contract/HOST.md` has the config, the marker, the routes, and the isolation rule.

The host page is the only page on the origin of the host, so it is the wall around a page. Its CSP has `default-src 'none'`; `script-src` is only `/_t/`; `connect-src` is only the bridge, its `/confirm` route, and the reload URL; `frame-src` is only `/a/<cap>/`. The page in the frame has an opaque origin and its own sandbox CSP, so it never reaches `/v1` and never gets the origin of the host.

`core.Host.ServeHost` writes the host page with its CSP and its headers. `Host.Handler()` mounts it at `/h/<cap>/`. `Host.ServeLatest` mints a short cap for the newest version of an id and redirects to `/h/<cap>/`, so a ticket link stays stable while each cap stays short-lived. `Link` gives the `host_url` of that route.

## The Go module

```go
import (
	"github.com/trebi-ai/trebi-artifacts/elements"
	core "github.com/trebi-ai/trebi-artifacts"
)

lib, err := elements.New(elements.FS())
```

`elements.Library` reads the committed packs and serves them at `/_t/<lib>@<major>/`. `contract.FS()` gives the fixture tree. `protocol.go` holds the types that a host and a page exchange.

`core.Check` validates a bundle and gives its `Tier` and its `Uses`. `core.NewHost` serves the versions of a `Store` under `/a/<cap>/`: the pages, the viewers, the React build, and the bridge routes `POST /bridge` and `POST /bridge/confirm`. Each reply carries a sandbox CSP, so a page never gets the origin of the host. `core.Host.ServeHost` serves the public host page at `/h/<cap>/`, and `Host.ServeLatest` redirects to it. `dirstore.New(root)` is a `Store` of a folder.

```go
host, err := core.NewHost(store, key, core.HostOptions{Elements: lib})
http.Handle("/", host.Handler()) // /a/, /h/, /_t/, and /bridge
```

## The CLI

```bash
go run ./cmd/trebi-artifacts check ./my-page            # the tier, the kind, the entry
go run ./cmd/trebi-artifacts check ./my-page --json
go run ./cmd/trebi-artifacts build ./my-page --portable -o ./out
go run ./cmd/trebi-artifacts export ./my-doc --format docx -o plan.docx
go run ./cmd/trebi-artifacts render ./my-report --data cars.json
go run ./cmd/trebi-artifacts serve ./my-page [--addr 127.0.0.1:0] [--open]
```

`check` runs `core.Check`. Tier A is a plain page, Tier B needs a static copy, and Tier C needs a host. `build --portable` copies a plain page, writes one `index.html` of a doc or a report, or makes a portable copy of a React page, a canvas, or a page that loads `/_t/`. The copy holds the runtime files that the page loads under `t/` and leaves out the assets unless `--assets` is set. A bundle that needs a host gives an error.

`export` writes a doc, a page, or a canvas as a file: `--format md|html|docx|pdf|png` with `-o <file>`. A doc gives md, docx, html, or a PDF; a page gives a PDF, a PNG, or one portable HTML file (a zip when a part cannot be inline); a canvas gives a PDF with one page for each board, a PNG for each board in a zip, or a portable HTML zip. A report is filled with its data file first. `--board` takes one board of a canvas. `pdf` and `png` use headless Chrome or Chromium of the machine; a machine with no browser gets an error that names it. `render` fills the report of a folder and prints its subject and its Markdown; `--data` gives other data, and `-o <file>` writes the Markdown to a file.

`serve` runs a host of one folder on a local address, with a random key and the isolation rule above, and prints its URL. It polls the folder every 500 ms and sends `event: files` with the names of the files that changed on `/_reload`, so the host page loads a plain page again at the same scroll and a canvas adds its new boards in place. `--open` opens the browser.

`inspect <dir>` serves the folder in the same way and opens its page with Chrome or Chromium of the machine at three sizes: phone, tablet, and desktop. It prints each fault (sideways scroll, small touch targets, accessibility faults, and errors of the page) and exits 1 when it finds one. `--shots <dir>` writes one screenshot for each size. The package `chrome` has the same check as `Browser.Inspect`.

## Bars and chart images

`t-bars` draws rows of horizontal bars, plain or stacked, with no dataset. `elements/schema/t-bars.schema.json` has the block, and `elements/examples/bars/` has three blocks.

The pack `ssr@1` has `chart.js`, a classic script that draws a chart spec as an SVG string with no DOM: `renderChartSVG(specJSON, rowsJSON, themeJSON, width, height)`. Trebi uses it to put a chart image in a mail.

## Canvases

The canvas viewer `canvas.html` shows the boards of `canvas.json` on one surface. A wheel pans, and Ctrl or ⌘ with the wheel (or a pinch) zooms. Play shows one board at a time, in the order of the boards: use the Play button, a double-click, or Enter on a board. Escape ends Play, and the arrow keys move. The host keeps the board in its address and steers Play with the events `canvas.play` and `canvas.stop`. Each board page loads `board.js`, which sends Escape, the arrow keys and the links between boards to the viewer.

## Develop

```bash
cd elements
pnpm install
pnpm check          # lint, types, unit tests, build, SSR check, size, packs
pnpm test:browser   # chromium and WebKit
```

From the root, `go test ./...` runs the module tests. `CLAUDE.md` has the layout, the version rule, the twin rule, and the release steps.

## License

MIT. See `LICENSE`.
