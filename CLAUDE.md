# CLAUDE.md

Instructions for humans and coding agents who work in `trebi-artifacts`.

## What this repository is

`trebi-artifacts` is the public page-host core of Trebi artifacts. It has three parts:

- The Go module at the root. `protocol.go` holds the wire types of `trebi-artifact/1`; `contract/` holds the fixtures and `CONTRACT.md`; `elements/elements.go` embeds the committed packs and serves them at `/_t/<lib>@<major>/`. The module also holds the page host core: the bundle rules, `Check`, the viewers, the content links, the bridge routes, the report, the export, and `NewHost`.
- The page library in `elements/`: the runtime `trebi.js`, the `t-*` web components, the public host page (`host.html` with its module `host.js`), the React pack `react@1`, the SSR pack `ssr@1`, the canvas and doc viewers.
- The committed packs in `elements/packs/`: the output of `elements/scripts/pack.mjs` for `elements@1`, `react@1`, and `ssr@1`.
- The stateless CLI in `cli/` and `cmd/trebi-artifacts/`: `check`, `build --portable`, `export`, `render`, and `serve`. trebi mounts the commands under `trebi artifact`.

The module may name Trebi. `trebi` owns the product. A host imports the module as `core` and the library as `elements`.

A host shows a page through the public host page at `/h/<cap>/`. The host page is the only page on the origin of the host. Its CSP allows scripts from `/_t/` only, `connect-src` only the bridge, its `/confirm` route, and the reload URL, and `frame-src` only `/a/<cap>/`. So the page in the frame never reaches `/v1` and never gets the origin of the host. `contract/HOST.md` has the config and the rule.

## Layout

| Folder | What it is |
| --- | --- |
| `protocol.go` | The wire types of `trebi-artifact/1`: the frames, the capabilities, the events, the error codes, the args and results, the comments, and the anchors. |
| `contract/` | The fixtures and `CONTRACT.md` of `trebi-artifact/1`, the dataset fixture in `contract/dataset/`, and the fixtures of `Check` in `contract/check/`. This is the source. `trebi-cloud` vendors a byte-identical copy. |
| `contract/contract.go` | `FS()` gives the embedded fixture tree. |
| `kind.go` | `Kind`, `DetectKind`, `MIME`, `Ext`, `Validate`, `FieldError`, `InvalidError` (`Invalid` makes one), `Draft`, and `ParseDraft`. |
| `manifest.go` | `Manifest`, `ReportSpec`, `DatasetSpec`, `Param`, `OpRef`, `Theme`, `ColumnType`, `ParseManifest`, `ParseRefresh`, and the readers of a manifest: `DatasetSpecs`, `ParamList`, `Collections`, `ConnectorOps`, `Ops`, `RequiredOps`, `ResolveEntry`, `CheckPaths`, `FileMIME`, and `ParamInputs`. `AppSchema` is the schema of an app description (`trebi-app/1`): `ParseManifest` accepts its envelope and keeps its app blocks raw, and only `trebi` reads them. |
| `check.go` | `Check` runs on a file tree and gives a `Report` with the `Tier` and the `Uses`. `CheckOptions` has the limits and the skip. `IsJSXEntry` and `IsBuildInput` tell the files of a React build. `Skip` names the folders and files that a folder save leaves out, with the environment and cache folders of Python. |
| `store.go` | `Version`, `File`, `Store`, `BuildCache`, and the errors of a store: `ErrNotFound`, `LimitError`, and `NotDeclaredError`. |
| `link.go` | `Linker` mints and verifies a content link (`Cap`). `Host` serves a version under `/a/<cap>/` and the runtime under `/_t/`, and each reply carries the sandbox CSP. `Handler()` also mounts the host page at `/h/<cap>/`. `Link` gives the URL and the `host_url` of a version. `HostOptions` has the library, the build cache, the comments, the handlers of the capabilities, and the clock. |
| `host.go` | The public host page. `ServeHost` writes `host.html` of the pack with the config at the marker and the host CSP. `ServeLatest` redirects a stable id to a short cap. `HostPageOptions` has the `Bridge` and the `Reload` URL. |
| `open.go` | `Host.Open` opens one file of a version by id, with no content link. `OpenPage`, `OpenViewer`, and `OpenBoard` are its three steps. `SetElements` gives the library to a host that had none at `NewHost`. |
| `bridge.go` | `Bridge` routes `POST /bridge` and `POST /bridge/confirm` to the handlers of the capabilities. `ConfirmRequiredError` is the error of a call that needs a confirm. |
| `doc.go`, `canvas.go`, `jsx.go` | The doc viewer, the canvas board page, and the React build of a JSX entry (`Build`). |
| `report.go`, `reportlib.md.tmpl`, `export.go`, `docx.go`, `sanitize.go` | `ReportTemplate` loads, checks, fills, and renders a report. `Export` gives HTML, Markdown, or DOCX. `sanitize.go` holds the HTML policy of a doc. |
| `dirstore/` | A `Store` of a folder. `New(root)` reads and writes `<root>/<id>/<n>/`. `NewBundle(dir, id)` is a read-only store of one folder. |
| `portable.go` | `BuildPortable` makes a copy of a bundle that opens from a folder with no host. |
| `live/` | `Watcher` scans a folder and sends the paths that changed; `Hub` is the SSE stream of a host (`event: files`). `cli/serve.go` uses both. |
| `cli/`, `cmd/trebi-artifacts/` | The stateless CLI: `check <dir>`, `build <dir> --portable -o <out>`, `export <dir>`, `render <dir>`, and `serve <dir>`. `cli.Command(Options)` is the root for the binary; `cli.Commands(Options)` are the subcommands for trebi. |
| `elements/` | The JS package and its build. `package.json`, the configs, `src/`, `scripts/`, `test/`, `examples/`, `kits/`, and `schema/`. |
| `elements/packs/` | The committed packs. Do not edit them by hand. |
| `elements/scripts/pack.mjs` | Writes the packs and the release tarball. |
| `elements/scripts/check-packs.mjs` | Checks that the committed packs equal a fresh build. |
| `.github/workflows/` | `check.yml` (go, js, browser, packs, contract) and `release.yml`. |

## Version rule

One tag `vX.Y.Z` covers the JS, the contract, and the Go module. The tag, `elements/package.json`, and the `version` of each pack manifest are equal. A release PR bumps the version and runs `pnpm build && node scripts/pack.mjs` again.

## Twin rule

A wire type moves to the module only when `trebi` defines no method on it; `trebi` then aliases it (`type Hello = core.Hello`). A wire type that has a `trebi` method (`AskArgs`, `Schema`, `DatasetIndex`) stays in `trebi`, and the module holds a twin with the same fields and JSON tags. A test in `trebi` decodes each fixture into both and compares. `Anchor` (`Find`, `Empty`) and `CommentState` (`Valid`) moved with their methods, because the methods are pure. `ColumnType` and `ParseColumnType` moved in v1.8.0, and the module type is the real type.

## Release steps

1. Merge the change and run `pnpm check` in `elements/`.
2. Bump `elements/package.json`, run `pnpm build && node scripts/pack.mjs`, and commit `elements/packs/`.
3. Tag `vX.Y.Z` and push the tag. `release.yml` checks that the tag, `package.json`, and the manifests agree, then attaches `trebi-artifacts_X.Y.Z.tar.gz`, `SHA256SUMS`, and the three pack manifests.
4. In `trebi`, bump `require github.com/trebi-ai/trebi-artifacts vX.Y.Z` and release `trebi`.
