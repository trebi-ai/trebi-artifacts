# AGENTS.md

Instructions for humans and coding agents who work in `trebi-artifacts`.

## What this repository is

`trebi-artifacts` is the public page-host core of Trebi artifacts. It is public and has the MIT license. It has three parts:

- The Go module at the root. `protocol.go` holds the wire types of `trebi-artifact/1`, `contract/` holds the fixtures and `CONTRACT.md`, and `elements/elements.go` embeds the committed packs. The module also holds the page host core: the bundle rules, `Check`, the viewers, the content links, the bridge routes, the report, the export, and `NewHost`.
- The page library in `elements/`. The runtime `trebi.js` sets `window.trebi` and speaks the bridge with the host of the page. The web components (`t-*` elements) in `index.js` read datasets, call connectors, and draw charts. `elements/` also holds the public host page (`host.html` with its module `host.js`), the React pack `react@1`, the SSR pack `ssr@1`, and the canvas and doc viewers.
- The committed packs in `elements/packs/`. They are the output of `elements/scripts/pack.mjs`. Do not edit them by hand.
- The stateless CLI in `cli/` and `cmd/trebi-artifacts/`: `check <dir>`, `build <dir> --portable -o <out>`, `export <dir>`, `render <dir>`, and `serve <dir>`. It reads a folder and writes a folder. It has no store, no accounts, and no connectors. trebi mounts the commands under `trebi artifact`.

A page runs in a sandboxed frame with an opaque origin. The page never reaches `/v1`. It posts frames to the host, and the host calls the daemon. A page of an app is different: Trebi serves it at `/apps/<name>/` as the top window, and its runtime calls the bridge route of the app with `fetch` (see "App pages" in `contract/CONTRACT.md`).

A host shows a page through the public host page at `/h/<cap>/`. The host page is the only page on the origin of the host. Its CSP allows scripts from `/_t/` only, `connect-src` only the bridge, its `/confirm` route, the export route, the share route, the reload URL, and the snapshot route, `img-src` only `data:` and `/_t/`, and `frame-src` only `/a/<cap>/`. It also sets `X-Frame-Options: DENY`. So the page in the frame never reaches `/v1`, and a site that frames the host page gets nothing. `contract/HOST.md` has the config and the rule.

Trebi embeds a release of this repository and serves it at `/_t/<lib>@<major>/…`. For example, `/_t/elements@1/index.js`. A page pins the major in its manifest (`"elements": "1"`).

This repository may name Trebi. `trebi` owns the contract. This repository follows it. A host imports the module as `core` and the library as `elements`.

## Layout

| Folder | What it is |
|---|---|
| `protocol.go` | The wire types of `trebi-artifact/1`: the frames, the capabilities, the events, the error codes, the args and results, the comments, and the anchors. |
| `chrome/` | Drives a headless Chrome or Chromium of the machine through the DevTools protocol on a pipe. `FindBrowser` gives its path, `New` makes a `Renderer` that prints a PDF and takes a PNG. |
| `contract/` | The fixtures and `CONTRACT.md` of `trebi-artifact/1`, `HOST.md` (the config of the host page), the tab marks `host-icons/<state>.svg` (`saved`, `live`, `waiting`: a dark tile with a ring), the dataset fixture in `contract/dataset/` (one `_dataset.json` and two Parquet files), and the fixtures of `Check` in `contract/check/`. This is the source. `trebi-cloud` vendors a byte-identical copy. `contract.go` embeds the tree; `FS()` gives it. |
| `kind.go` | `Kind`, `DetectKind`, `MIME`, `Ext`, `Validate`, `FieldError`, `InvalidError` (`Invalid` makes one), `Draft`, and `ParseDraft`. |
| `manifest.go` | `Manifest`, `ReportSpec`, `DatasetSpec`, `Param`, `OpRef`, `Theme`, `ColumnType`, `ParseManifest`, `ParseRefresh`, and the readers of a manifest: `DatasetSpecs`, `ParamList`, `Collections`, `ConnectorOps`, `Ops`, `RequiredOps`, `ResolveEntry`, `CheckPaths`, `FileMIME`, and `ParamInputs`. `AppSchema` is the schema of an app description (`trebi-app/1`): `ParseManifest` accepts its envelope and keeps its app blocks raw, and only `trebi` reads them. |
| `check.go` | `Check` runs on a file tree and gives a `Report` with the `Tier` and the `Uses`. `CheckOptions` has the limits and the skip. `IsJSXEntry` and `IsBuildInput` tell the files of a React build. `Skip` names the folders and files that a folder save leaves out, with the environment and cache folders of Python. The runtime and the Claude bridge count only in script contexts. |
| `store.go` | `Version`, `File`, `Store`, `BuildCache`, and the errors of a store: `ErrNotFound`, `LimitError`, and `NotDeclaredError`. |
| `link.go` | `Linker` mints and verifies a content link (`Cap`). `Host` serves a version under `/a/<cap>/` and the runtime under `/_t/`, and each reply carries the sandbox CSP. `Handler()` also mounts the host page at `/h/<cap>/`. `Link` gives the URL and the `host_url` of a version. `HostOptions` has the library, the build cache, the comments, the handlers of the capabilities, and the clock. |
| `host.go` | The public host page. `ServeHost` writes `host.html` of the pack with the config at the marker and the host CSP. It fills the state of the artifact (`State`, `N`, `Of`), the `Icon` (a data URL of the `icon` file of the manifest, at most 64 KiB), and the `Export` route. `HostIcon(state)` gives the data URL of the mark of a state (a tab icon, from `contract/host-icons/`). `ServeLatest` redirects a stable id to a short cap. `HostPageOptions` has the `Bridge` and the `Reload` URL, the `State`, `Of`, `Export`, `Share`, `Switch`, `Timeline`, `Follow`, `VersionURL`, `LatestURL`, and `Snapshot`. `HostVersion` is one saved version. `HostTimeline` is the list of the versions, newest first, with `Changed`, the count of files of the newest state that differ from the newest version; `Newest()` gives the number of the newest version, and `Progress()` says that the newest state is not a saved version. A nil `Timeline` changes nothing for a host that sets no new field. |
| `open.go` | `Host.Open` opens one file of a version by id, with no content link. `OpenPage`, `OpenViewer`, and `OpenBoard` are its three steps. `SetElements` gives the library to a host that had none at `NewHost`. |
| `bridge.go` | `Bridge` routes `POST /bridge` and `POST /bridge/confirm` to the handlers of the capabilities. `ConfirmRequiredError` is the error of a call that needs a confirm. |
| `doc.go`, `canvas.go`, `jsx.go` | The doc viewer, the canvas board page, and the React build of a JSX entry (`Build`). |
| `report.go`, `reportlib.md.tmpl`, `export.go`, `docx.go`, `sanitize.go` | `ReportTemplate` loads, checks, fills, and renders a report. `Export` gives HTML, Markdown, or DOCX. `FormatsOf` gives the formats of a kind: pdf, docx, md and html for a doc; pdf, png and html for a page or a canvas. `ExportBundle` makes one file of each format; pdf and png need a `Renderer` and a URL of the served version. `sanitize.go` holds the HTML policy of a doc. |
| `dirstore/` | A `Store` of a folder. `New(root)` reads and writes `<root>/<id>/<n>/`. `NewBundle(dir, id)` is a read-only store of one folder. |
| `portable.go` | `BuildPortable` makes a copy of a bundle that opens from a folder with no host: a plain page copies its files, a doc and a report become one `index.html`, a React page and a canvas get the runtime under `t/` with the `/_t/` paths rewritten, and a bundle that needs a host gives an error. |
| `live/` | `Watcher` scans a folder and sends the paths that changed; `Hub` is the SSE stream of a host (`event: files`). `SendTimeline` sends `event: timeline` with a `HostTimeline` to each open stream and keeps it: a stream that connects gets the last timeline after `: connected`. `cli/serve.go` uses both. |
| `cli/` | The commands of the CLI: `check`, `build`, `export`, `render`, and `serve`. `Command(Options)` is the root for the binary, and `Commands(Options)` are the subcommands that trebi mounts. |
| `cmd/trebi-artifacts/` | The binary `trebi-artifacts`. |
| `elements/` | The JS package: `package.json`, the configs, `src/`, `scripts/`, `test/`, `examples/`, `kits/`, `schema/`, and `packs/`. |
| `elements/src/runtime/` | The bridge (`bridge.ts`), the frame types and the codec (`protocol.ts`), the capabilities (`capabilities.ts`), the theme (`theme.ts`), and the entry `trebi.ts`. |
| `elements/src/theme/` | `defaults.css` has the dark and light `--t-*` tokens for a page with no host. `color.ts` turns `oklch()` into `rgb()` for ECharts. |
| `elements/src/chart/` | The chart spec `trebi-chart/1` (`spec.ts`, `jsonschema.ts`), the shaping of rows (`shape.ts`, `time.ts`), the ECharts adapter (`echarts.ts`), the theme and formats (`theme.ts`, `format.ts`), and the lazy loading of ECharts (`modules.ts`, `forms/`). Only `forms/`, `modules.ts`, and `ssr.ts` import `echarts`, so that the bundle `index.js` stays small. `ssr.ts` is the entry of the pack `ssr@1` (see "Chart images for mail"). `intl.ts` is the small `Intl` that `ssr.ts` installs where the runtime has none. |
| `elements/src/elements/` | One file for each `t-*` element. `define.ts` registers an element once. `base.ts` has `TElement` (the shadow root, the four states, one run of `load` for each change) and `resolveSource`. The data elements are `t-dataset`, `t-query`, `t-param`, `t-table`, `t-kpi`, `t-form`, and `t-button`. `t-chart` reads the same sources. `t-kpi` also shows a literal value with no dataset. `t-card` shows one list item with no dataset. `t-bars` shows rows of bars with no dataset; `bars.ts` holds its rules with no DOM. `tone.ts` has the five tones and their tokens. `t-markdown` shows Markdown with live blocks. `t-ask` is a prompt box for the `ask` capability. `snapshot.ts` has the `Snapshottable` interface: `t-chart` and `t-kpi` draw themselves as a PNG for an export. |
| `elements/src/markdown/` | `markdown.ts` (marked, the fence rules) and `sanitize.ts` load lazily, as the chunk `markdown-*.js`. `anchor.ts` (static) finds a comment quote in the rendered text and wraps it in `mark`. |
| `elements/src/doc/` | `doc.html` is the viewer page of a doc. `doc.ts` is its module `doc.js` (`DocViewer`): it answers the host event `snapshot` with `snapshot.result`, sends `page.live` after the first draw, patches the doc on `files.changed` (the text block by block, a changed image in place), and shows a change on `live.jump`. A patch that fails posts `page.remount`. |
| `elements/src/canvas/` | `canvas.html` is the viewer page of a canvas. `canvas.ts` is its module `canvas.js` (`CanvasViewer`): `apply(paths)` merges a change of the files, and the camera stays. A changed board patches itself in its frame (the board sent `page.live`): the viewer sends `files.changed` to that frame and makes a new frame only on `page.remount`. It forwards `page.patched` to the host with `board` and a first change of kind `board` that names the board, shows the "Updated" mark on the label of the board, and centers the board on `live.jump {board}`. `escape.ts` holds the keys and the links that `board.js` forwards. `camera.ts` and `diff.ts` hold the camera math and the diff of two docs with no DOM, so the unit tests run them in node. |
| `elements/src/host/` | The public host page: `host.html` and its module `host.js`. `state.ts` has the state of the artifact (`saved`, `live`, `waiting`): the title of the tab, the version chip, and the mark of the tab (the SVG of `contract/host-icons/` as a data URL, or the icon of the artifact). `export.ts` has the rows of the Export menu for each kind and the call of the export route. `assets/apple-touch-icon.png` is the saved mark at 180 px. The page reads the config at `#trebi-host`, frames the artifact page, and speaks the bridge for it: hello and ready, the requests and the confirm dialog, the local downloads, the `?board=` of a canvas, the theme events, and the reload events. On `files.changed` it loads the frame again, unless the page sent `page.live`: then it forwards the paths, shows the "Updated" pill of each `page.patched`, makes a new frame on `page.remount {anchor}`, and posts `live.jump` from the pill. A `page.patched` with `board` names the board in the pill, and Show posts `live.jump {board}`. The bar shows the version chip after the title, and Export at the right when the config has an export route: the menu lists the formats of the kind, the arrow keys move, Escape closes, a running row is busy, and the file saves with the name of `Content-Disposition`. The first change of the files of a waiting draft makes it live. A config with a `timeline` adds the version picker: `versions.ts` is a lazy chunk with the pure functions of the picker, the pill, and the snapshot call, and the menu of the picker. The header shows "Latest · in progress" or "Latest · v<n>" on a page that follows the newest state (`follow`), and "v<n> · latest" or "v<n> · old" with "Go to latest" on a fixed page. A solid ring marks a saved version and a dashed ring marks a state in progress. A fixed page gets no `live=1` and no `files` event in its frame; each `event: timeline` of the stream draws the picker, the pill "N changes since v<n>" with Show, and "Go to latest" again. `window.trebiHost` has `snapshotNow()`, which saves the newest state as a version and gives its number, and `freezeAt(n)`, which goes to the page of a version with the query and the hash of the page. It uses `fetch` only with the bridge, the `/confirm` route, the export route, the snapshot route, and the reload URL of the config. |
| `elements/src/live/` | `sync.ts` is the shared chunk that `live.js` and `board.js` load: it reads the source of the page at load, keeps it as the baseline of the next diff, sends `page.live`, and on `files.changed` or `live.jump` loads the lazy chunk. `live.ts` is the pack `live.js` (a 1.25 KiB gzip budget with the chunk): the scroll sync of a page with the host page (`page.scroll` with an anchor, at most once each 200 ms, and `scroll.restore`). `patch.ts` is the lazy chunk (6 KiB): `onHost` takes the events of the host, with a patch at a time; a diff of two sources with no dependency; the patch of the live DOM, the styles, the images, the anchors, and `live.jump`. A change that the page cannot patch gives `page.remount {anchor}`. A page whose `<html>` has `data-dc` leaves `files.changed` to its own runtime. |
| `elements/src/data/` | The data layer. `types.ts` has the shapes. `hyparquet.ts` is the default reader: range reads, pruning by `min`/`max` and by month, filters, and aggregates. `duckdb.ts` runs SQL for `t-query`; it loads on the first query only. `store.ts` has `DatasetStore` and `QueryStore`: one result for each distinct query, and the filters of `t-param`. `registry.ts` has one `DataRegistry` for each document. `prune.ts`, `query.ts`, `aggregate.ts`, `expr.ts`, `schema.ts`, `csv.ts`, and `errors.ts` hold the pure parts. |
| `elements/kits/react/` | The pack `react@1`: React pages. `src/` has one entry file for each library (`react.ts`, `recharts.ts`, ...), `src/ui/` the shadcn/ui components, `src/lib/utils.ts` the `cn` helper. `boot.ts` mounts the page. `importmap.json` maps each bare name to a file in the pack or to a pinned CDN URL. `entries.ts` lists the build entries. `theme.css` and `tailwind-config.js` map the shadcn variables to the `--t-*` tokens. `vendor/` has the Tailwind v3 browser build, as it comes from `cdn.tailwindcss.com`. |
| `elements/schema/` | `trebi-chart-1.schema.json`, the JSON Schema of the chart spec, and `t-bars.schema.json`, the JSON Schema of the `t-bars` block. The build copies both to `dist/`. |
| `elements/examples/` | `pipeline.html` is the App page. `charts/*.json` has one spec for each mark. `bars/*.json` has three `t-bars` blocks. `data/deals.json` is the sample dataset. The tests use them, and `trebi` uses `bars/` as a reference for its mail render. |
| `elements/test/unit/` | Node tests. `contract.test.ts` checks the codec against `contract/`. |
| `elements/test/browser/` | Browser tests for chromium and WebKit. |
| `elements/scripts/` | `size.mjs` is the size gate. `duckdb-files.ts` is the Vite plugin that emits the DuckDB WASM, its worker, and the Parquet extension as files. `preload-graph.ts` is the Vite plugin that emits `preload.json`: the static import closure of each entry and of each lazy part (`markdown`, `data`, `chart`, `chart:<mark>`, `duckdb`). The daemon reads it to write `modulepreload` tags. `pack.mjs` writes the committed packs in `elements/packs/` (`elements@1/`, `react@1/`, and `ssr@1/`), with their `manifest.json`, the tarball `trebi-artifacts_<version>.tar.gz`, and `SHA256SUMS`. `check-packs.mjs` builds the packs fresh and compares the decoded bytes and `raw_sha256`. It checks that each path in `preload.json` is packed. `ssr-check.mjs` runs `dist-ssr/chart.js` in a bare `node:vm` context, as `trebi` runs it in goja. |
| `elements/dist/`, `elements/dist-react/`, `elements/dist-ssr/` | The build outputs of the elements, of `react@1`, and of `ssr@1`. They are not in git. |
| `.github/workflows/` | `check.yml` (go, js, browser, packs, contract) and `release.yml`. |

## Docs

A doc is `doc.md`: Markdown with fenced element blocks. The info string is the element and the block id: ```` ```t-chart #revenue ````. The body is JSON. For `t-chart` the body is the chart spec, plus two block keys: `values` (a list of row objects, the inline rows) and `height` (a number). The fence takes them out of the body before the spec check and sets them as attributes. A body with neither key is the `spec` text as it is. For any other element the body is its attributes (a value that is not text becomes JSON; `text` is the text of the element). The elements are `t-dataset`, `t-query`, `t-param`, `t-chart`, `t-table`, `t-kpi`, `t-card`, `t-bars`, `t-form`, `t-button`, and `t-ask`. A bad body shows an error box and the rest of the page stays. Only top-level fences make elements. HTML in Markdown passes the sanitizer in `sanitize.ts` (allow list, no script, no `javascript:` link, no SVG image).

- Two or more adjacent `t-kpi` blocks share one row, `[part="kpi-row"]`, a grid. Each block keeps its `data-block`.
- `t-kpi` with no `data` and with element text is in literal mode: the text is the value (a number that the server computed). `delta` is the change line. `tone` (`good`, `warn`, `bad`, `info`, `neutral`) sets its color. With no tone, a delta that starts with `+` is good, and one that starts with `-` or `−` is bad. An unknown tone is neutral. With `data`, `delta` and `tone` have no effect.
- The `delta` of `t-kpi` and the trend line of `trend` show as a pill in the tone color. The `info` tone of the pill is neutral. `unit` is smaller text after the value. `spark` is a JSON list of numbers for a trend line under a literal value; a null is a gap. `color` is the palette index (1 to 8) or the hex color of the trend line.
- `t-bars` is rows of horizontal bars with no dataset. `elements/schema/t-bars.schema.json` owns the block, and `trebi` draws the same block in mail. Its keys are `title`, `min`, `max`, `unit`, `format`, `band`, `ref`, `color`, `tones`, `invert`, `series`, `legend`, and `rows`. `format` gives the count of fixed decimals ("0.0" is 1). A row with `values` is stacked: it fills the track with the share of each series. A row with no value shows "no data". A row `tone` wins over `tones`. In a fence, `legend: false` and `invert: false` stay as the text `false`, because a flag of `t-bars` can be false. Bad JSON or `rows` that is not a list shows the error state.
- `t-card` is one list item: a car, a deal, a repository. Its attributes are `heading`, `href`, `subtitle`, `badge`, `tag`, `tone`, `facts`, `image`, and `image-source`. The element text is a Markdown body. `href` makes the heading and the picture a link only for `http:` and `https:`. The picture is 140 px wide with its full height, at the top of the card. `facts` is a JSON array of text or `{label, value}`; a bad value shows the error state. `tone` colors the left border and the badge; an unknown tone is neutral. `image` is an `https:` URL or a relative path with no `..`; any other value shows no image. The viewer shows `image-source` when `image` is empty: the daemon keeps the original URL of a copied image there for mail. A `t-*` fence in the body makes no element and does not show.
- `doc.html` is served as the entry of a doc, next to `doc.md`, with `/_t/elements@1/` paths. `t-markdown` reads `doc.md` with `fetch`, so the daemon must answer that request from the `Origin: null` frame with CORS, as for data files.
- The daemon replaces the marker `<!--trebi:doc-->` in `doc.html` with its own render of the text: `<div data-prerender>`, with a `.t-skel` placeholder for each block. `t-markdown` shows that child in a slot in place of its skeleton until it draws the Markdown. `doc.html` holds the styles of the prerendered text, with `var(--t-*, <fallback>)`, because the tokens come later. With no daemon, the marker is a comment and nothing changes.
- `doc.html` has `data-trebi-ready="manual"`. `doc.js` posts `page.ready` after `TMarkdown.settled()`: the Markdown is drawn and each block left the loading state, or 10 seconds passed. Then it posts `page.live {patch: true}`.
- The live patch of a doc (OVERSIRE-995) is in `TMarkdown.patch()`. It reads `doc.md` again with `cache: "no-store"` and splits the Markdown into blocks: a fenced element block, and each top-level node of the HTML between the fences. A block with an id matches by its id; another block matches by the hash of its content, in order (a longest common sequence of the keys). A changed block in a gap replaces the old one. An equal block keeps its node, so a chart keeps its state. A fenced block with the same id and the same element keeps its node and gets its new attributes. Two or more adjacent `t-kpi` blocks share a `kpi-row` node that stays when all its blocks stay. The view keeps the block at the top of the viewport at its offset. The label of a change is the nearest heading at or before the block, else the block id, else a word for the kind. `target` is the block id, or `data-live-target` on the node. `doc.ts` reads `trebi.json` once for the case where the manifest names another entry than `doc.md`.
- Comments need the `comments` capability. `t-markdown` lists the comments, wraps the quote of an open comment in `mark[data-comment]`, and sets `data-commented` on a commented block. It reads the list again on the host event `comments.changed`. A click posts `comment.focus` with `{comment}` for a highlight and `{block}` for a block. Without the capability, nothing shows and nothing posts.
- A quote that has Markdown marks (`*`, `_`, `` ` ``, `~`) in the source matches the rendered text with those marks removed.
- The host asks for images with the host event `snapshot` `{request, blocks?}`. The page answers with the page event `snapshot.result` `{request, images: {<block id>: {png}}}`, where `png` is base64. A block with no image (a table) is not in the answer. The export uses its data.
- The shapes of `comments`, `assets`, `user`, `comment.focus`, `comments.changed`, `snapshot` and `snapshot.result` are in `elements/src/runtime/protocol.ts`. `trebi` has no fixtures for them yet. Do not add them to `contract/`.

## Chart images for mail

The pack `ssr@1` has one file, `chart.js`: a classic script (IIFE, target es2017) that `trebi` runs in goja to draw a chart for a mail. No page loads it. It is not in `elements@1`, because a share uploads each file of `elements@1`.

- The script sets `globalThis.renderChartSVG(specJSON, rowsJSON, themeJSON, width, height)` and returns an SVG string. It throws an `Error` for a bad spec (`spec <path> <message>; …`), for rows that are not a list of objects, and for a width or height outside 50 to 4000.
- `specJSON` is a trebi-chart/1 spec. `rowsJSON` is a list of row objects; the `filter` of the spec applies to them. `themeJSON` is an object or an empty string: `scheme`, `palette` (a list of colors), `text`, `muted`, `grid`, `axis`, `tooltipBg` (also the background), `fontSans`, `fontMono`, `locale`, and `timeZone`. A missing key takes the light house value (`ssrTheme` in `ssr.ts`).
- It uses `toEChartsOption` with the ECharts SVG renderer in `ssr` mode and `animation: false`, so the image and the page chart have the same option.
- The script uses no DOM and no timer other than `setTimeout` and `clearTimeout`, which the caller stubs. It installs `structuredClone` and a small `Intl` (`intl.ts`) when the runtime has none. The small `Intl` knows English and Portuguese, and it formats dates in UTC only.
- A change that breaks this contract is `ssr@2`.

## Canvases

A canvas is `canvas.json` and one HTML file for each artboard. `trebi` checks the shape on save, and `contract/CONTRACT.md` "Canvases" owns it. The viewer draws the boards on one surface that the person pans and zooms.

- `canvas.html` is served at the root of the content link of a canvas, with `/_t/elements@1/` paths. It reads `canvas.json` with `fetch`. A board path resolves against the root of the link.
- Only the viewer page gets `frame-src <base>`. Each board loads in a frame with `sandbox="allow-scripts"`. A board frame shows only when the board is in view and at least 160 px wide, and at most 16 frames show at one time. Other boards show their title on a card.
- The viewer has Play. A layer over the canvas shows one board in a new frame, scaled to fit and never above 100%, with a bar: Back to the canvas (Escape), the board title, "n of N", previous, next, and Restart. The order is `boardOrder()`, with no wrap. The toolbar Play starts at the first board. A double-click, Enter on a board, and the Play button of an interactive board start at that board. Restart goes to the first board with a new frame.
- A board with `is_interactive: true` has working controls. Its label shows the tag `Interactive` with a play icon, and its Play button shows at all times. A static board has no Play button. A board takes no pointer input on the canvas. Its controls work in Play. Each board has an edge of 1 screen px in a mix of the foreground color, and a shadow, so that the edge shows on the dotted ground at each zoom. A frameless board has neither.
- Each move makes a new frame and removes the old one. Never change `src` of a live frame: that adds an entry to the browser history, and the host keeps its own history of `?board=`.
- A changed board does not get a new frame while its frame said `page.live`: the viewer sends `files.changed {paths: [board]}` to the frame, and the board patches itself (OVERSIRE-994). The viewer makes a new frame for that board only on `page.remount`, and keeps the old frame until the new one loads. The "Updated" mark on the label of the board goes away after 8 s (the life of the pill of the host), or on `live.jump {board}`, which also centers the board. The camera moves only then.
- On each change of Play the viewer sends `canvas.open` `{board}`, and `canvas.close` when Play ends. It sends them also for a change that the host asked for. The host steers Play with `canvas.play` `{board?}` and `canvas.stop`. A `canvas.play` before the canvas loads waits for it. An unknown board from the host sends `canvas.close`. With no host, Play works and posts nothing.
- During Play no preview frame shows. A board in Play has no bridge.
- Wheel: a plain wheel pans in x and y. Ctrl (a trackpad pinch) or ⌘ zooms around the pointer, at most about ×1.28 for each step. Shift with only `deltaY` pans in x. The WebKit gesture events zoom by `scale`. `wheelAction()` in `camera.ts` holds the rule.
- Keys: `+` and `-` zoom, `Shift+1` fits, the arrows pan (Shift for more), Tab goes through the boards in `order`. A focused board out of view comes to the middle. In Play, Escape ends Play and the left and right arrows move.
- A board label hides when it meets a note or another board at the current zoom. The viewer reads the note areas from the layout. A viewer with no size (a hidden host) keeps its camera and fits again when it shows.
- `board.js` is the module of a board page. The daemon adds it to each HTML file of a canvas. It posts to its parent, which is the viewer in Play: `canvas.close` on an Escape that the page does not handle, `canvas.step` `{by}` on a left or right arrow that the page does not handle (not in a text field, no modifier), and `canvas.link` `{href}` on a plain click on a link to an `.html` file of the same origin, after it stops the navigation. A link to a board moves Play. A link to another file of the bundle shows that file in the Play stage. It also posts `page.ready` at `load`. It patches the board in place as a page does (`sync.ts` and the lazy chunk of the live patch): it sends `page.live` to the viewer after it reads its own source, and on `files.changed` it answers `page.patched` or `page.remount`; on `live.jump {target}` it scrolls to the target and outlines it. It uses literals, not the `PROTOCOL` import, so that it stays under 1.5 KiB with its chunk.
- `canvas.html` has `data-trebi-ready="manual"`. A board shows a spinner until its frame loads. `canvas.js` posts `page.ready` after `canvas.json` and the frames of the first sync load (`framesLoaded()`, at most 3 seconds).
- The viewer box uses `overflow: clip`. With `overflow: hidden`, a focus scrolls the box and the camera and the screen do not agree.

## Rules

- Page isolation is a guarantee of the module, and `host_test.go` tests it. Each reply under `/a/` and each HTML reply under `/_t/` carries `Content-Security-Policy` with `sandbox allow-scripts` and never `allow-same-origin`, `allow-forms`, or `allow-top-navigation`. `connect-src` lists only the folder of the cap and `/_t/`, never `'self'`, `*`, or the bare origin. `ContentCSP` cannot make `allow-same-origin`. The bridge routes send no CORS headers, refuse `Origin: null` with 403, and take only `application/json`. A host can share its port with a private API because of this.
- `contract/` is the source of the fixtures. A change starts here, with the `CONTRACT.md` and the Go wire types. `trebi-cloud` vendors a byte-identical copy. Do not edit a vendored copy in `trebi-cloud` by hand.
- The build sets `process.env.NODE_ENV` (`define` in `vite.config.ts`). A page has no `process`, and ECharts fails without it.
- `elements/kits/react/vendor/tailwind-3.4.17.js` is tracked. A change to the Tailwind version replaces that file.
- Do not edit `elements/schema/trebi-chart-1.schema.json` without a new spec version. `elements/test/unit/spec.test.ts` checks the small validator in `elements/src/chart/jsonschema.ts` against Ajv. A change to `elements/schema/t-bars.schema.json` that breaks a block needs the same change in the mail render of `trebi`.
- Do not import `echarts` outside `elements/src/chart/forms/`, `elements/src/chart/modules.ts`, and `elements/src/chart/ssr.ts`. A static import puts ECharts in `index.js`, and `pnpm size` fails. `ssr.ts` is a separate build that no page loads.
- The snapshots in `elements/test/unit/snapshots/` hold the ECharts option of each example. When an adapter change is on purpose, run `pnpm test -u` and review the diff.
- `react@1` is one build with one copy of React. Do not mark `react` as external for the libraries. The page, `boot.js`, and each library must share the same chunk. Each new library or shadcn/ui component needs a line in `importmap.json` (`elements/test/unit/importmap.test.ts` checks it).
- `boot.js` loads `@trebi/runtime` and `@trebi/elements` by bare name. The import map sends them to `elements@1`. `trebi` builds the shell page of a React page: the import map, `theme.css`, `tailwind.js`, `<div id="root">`, and a module that calls `mount` of `boot.js`.
- Large libraries (`three`, `plotly`, `@tensorflow/tfjs`, `tone`, `mammoth`) resolve to jsDelivr with a pinned version. The host must be in `cdnHosts` of the content CSP in `trebi`.
- A change to the Tailwind version replaces the file in `elements/kits/react/vendor/`. Do not edit that file.
- An attribute change that breaks an existing page is a new major. Never change the meaning of an attribute in place.
- `trebi.js` posts `page.ready` once for each load, at the `load` event. A page whose `<html>` has `data-trebi-ready="manual"` calls `trebi.ready()` itself.
- `trebi.js` stays small. `elements/scripts/size.mjs` holds the limits. A chunk that only a dynamic `import()` loads (chart, DuckDB) does not count for the entry. It has its own limit. The lazy lines are the chart chunks, `hyparquet`, `duckdb`, and the files in `assets/` (the WASM, the worker, and the Parquet extension).
- The page has an opaque origin. `new Worker(url)` throws there, so a worker starts from a `blob:` URL. WASM needs `'wasm-unsafe-eval'` in the CSP.
- hyparquet is the default reader. DuckDB loads only for `t-query` with `sql`, in lazy chunks. Do not import `elements/src/data/duckdb.ts` statically.
- DuckDB loads Parquet as an extension and asks `extensions.duckdb.org` for it. The CSP blocks that host. So the build puts `parquet.duckdb_extension.wasm` in the pack (`assets/duckdb-ext/`), checks its pinned sha256, and `duckdb.ts` sets `custom_extension_repository` to that folder. A new DuckDB version needs a new path and a new digest in `elements/scripts/duckdb-files.ts`.
- The `filesystem` options of `db.open` in `duckdb.ts` are on purpose. With the defaults, DuckDB reads each file in full instead of by range.
- The daemon must answer a data request from the `Origin: null` frame with CORS and `Accept-Ranges`. DuckDB sends `HEAD` with `Range: bytes=0-` and needs status 206 and a `Content-Length` of the range. The pack server in `elements/test/helpers/packServer.ts` shows the headers.
- A `t-param` filter on a dataset does not reach the SQL of a `t-query`. It filters the result columns of the query.
- A filter of `t-param` and the data of `t-chart` use the same store, so one change reads each distinct query once.
- ECharts cannot do color math on `oklch()`. Convert each token with `toRgb`.
- Trebi.app uses WKWebView. Browser tests run on chromium and on WebKit.
- A failure shows the text of the daemon error, as it is. Do not make up a new message for an error code.
- Write all prose in ASD-STE100 Simplified Technical English. Write one paragraph per line, with no hard wraps. Keep comments short.
- Do not put secrets in this repository. It is public.

## Commands

Use pnpm.

```bash
cd elements
pnpm install
pnpm check           # lint, types, unit tests, build, the SSR check, size, and the committed packs
pnpm lint            # biome
pnpm typecheck       # tsc
pnpm test            # unit tests in node
pnpm test:browser    # chromium and WebKit; TREBI_BROWSERS=chromium to run one
pnpm build           # elements/dist/ (elements), dist-react/ (react@1), and dist-ssr/ (ssr@1)
pnpm ssr:check       # dist-ssr/chart.js in a context with no Intl and no DOM; run it after pnpm build
pnpm pack:embed      # elements/packs/ (the committed packs) and the tarball; run it after pnpm build
pnpm size            # the size gate; run it after a build
pnpm check:packs      # the committed packs equal a fresh build

go test ./...        # the Go module at the root; run it from the repo root
go run ./cmd/trebi-artifacts check <dir> [--json]
go run ./cmd/trebi-artifacts build <dir> --portable -o <out> [--data f.json] [--assets] [--json]
go run ./cmd/trebi-artifacts export <dir> --format pdf|png|html|md|docx [--board PATH] [--paper letter|a4] -o <file>
go run ./cmd/trebi-artifacts render <dir> [--data f.json] [-o <file>]
go run ./cmd/trebi-artifacts serve <dir> [--addr 127.0.0.1:0] [--open]
```

A command prints each field of an invalid bundle on its own line on stderr and exits 1. A usage error exits 2. The commands return the exit code in the error; `main` exits, so a test can call `Run`.

The release has one manifest file for each build, `<lib>-<major>.manifest.json`. Trebi Cloud accepts a runtime build only when it matches that file.

`contract.test.ts` checks the JS codec against `contract/`. The Go test `TestContractFixtures` at the module root checks each fixture against its type.

`check-packs.mjs` builds the packs fresh into a temp folder. It fails with the list of files that differ. Run it in `elements/` after `pnpm build`.

## Version rule

One tag `vX.Y.Z` covers the JS, the contract, and the Go module. The tag, the `version` in `elements/package.json`, and the `version` of each pack manifest are equal. A release PR bumps the version and runs `pnpm build && node scripts/pack.mjs` again.

## Twin rule

A wire type moves to the module only when `trebi` defines no method on it. Then `trebi` aliases it (`type Hello = core.Hello`). A wire type that has a `trebi` method stays in `trebi` (`AskArgs`, `Schema`, `DatasetIndex`). The module holds a twin with the same fields and JSON tags. A test in `trebi` decodes each fixture into both types and compares them.

`Anchor` (`Find`, `Empty`) and `CommentState` (`Valid`) moved with their methods, because the methods are pure. `ColumnType` and `ParseColumnType` moved in v1.8.0. The module type is the real type.

## CI

`.github/workflows/check.yml` runs on the self-hosted runners.

- `go` runs `go test ./...` and golangci-lint at the root.
- `js` runs lint, types, unit tests, build, the SSR check, and size in `elements/` on Linux.
- `browser` runs the browser tests on macOS in `elements/`. The chart tests save screenshots in `elements/test/browser/__screenshots__/`, which is not in git. The Linux runner is Ubuntu 20.04, which Playwright no longer supports.
- `packs` runs `check-packs.mjs`.
- `contract` runs the Go fixture test against `contract/`. The JS codec test runs in `js` (`pnpm test`).

A runner registers to one repository. See "CI runners" in the `AGENTS.md` at the root of the workspace.

## Release steps

1. Merge the change and run `pnpm check` in `elements/`.
2. Bump `elements/package.json`, run `pnpm build && node scripts/pack.mjs`, and commit `elements/packs/`.
3. Tag `vX.Y.Z` and push the tag. `release.yml` checks that the tag, `package.json`, and the manifests agree. Then it attaches `trebi-artifacts_X.Y.Z.tar.gz`, `SHA256SUMS`, and the three pack manifests. The release also holds the CLI tarballs of darwin and linux, and it updates the formula in `trebi-ai/homebrew-tap`.
4. In `trebi`, bump `require github.com/trebi-ai/trebi-artifacts vX.Y.Z` and release `trebi`.
