# CLAUDE.md

Instructions for humans and coding agents who work in `trebi-artifacts`.

## What this repository is

`trebi-artifacts` is the public page-host core of Trebi artifacts. It has three parts:

- The Go module at the root. `protocol.go` holds the wire types of `trebi-artifact/1`; `contract/` holds the fixtures and `CONTRACT.md`; `elements/elements.go` embeds the committed packs and serves them at `/_t/<lib>@<major>/`.
- The page library in `elements/`: the runtime `trebi.js`, the `t-*` web components, the React pack `react@1`, the SSR pack `ssr@1`, the canvas and doc viewers.
- The committed packs in `elements/packs/`: the output of `elements/scripts/pack.mjs` for `elements@1`, `react@1`, and `ssr@1`.

The module may name Trebi. `trebi` owns the product. A host imports the module as `core` and the library as `elements`.

## Layout

| Folder | What it is |
| --- | --- |
| `protocol.go` | The wire types of `trebi-artifact/1`: the frames, the capabilities, the events, the error codes, the args and results, the comments, and the anchors. |
| `contract/` | The fixtures and `CONTRACT.md` of `trebi-artifact/1`, and the dataset fixture in `contract/dataset/`. This is the source. `trebi-cloud` vendors a byte-identical copy. |
| `contract/contract.go` | `FS()` gives the embedded fixture tree. |
| `elements/` | The JS package and its build. `package.json`, the configs, `src/`, `scripts/`, `test/`, `examples/`, `kits/`, and `schema/`. |
| `elements/packs/` | The committed packs. Do not edit them by hand. |
| `elements/scripts/pack.mjs` | Writes the packs and the release tarball. |
| `elements/scripts/check-packs.mjs` | Checks that the committed packs equal a fresh build. |
| `.github/workflows/` | `check.yml` (go, js, browser, packs, contract) and `release.yml`. |

## Version rule

One tag `vX.Y.Z` covers the JS, the contract, and the Go module. The tag, `elements/package.json`, and the `version` of each pack manifest are equal. A release PR bumps the version and runs `pnpm build && node scripts/pack.mjs` again.

## Twin rule

A wire type moves to the module only when `trebi` defines no method on it; `trebi` then aliases it (`type Hello = core.Hello`). A wire type that has a `trebi` method (`AskArgs`, `ColumnType`, `Schema`, `DatasetIndex`) stays in `trebi`, and the module holds a twin with the same fields and JSON tags. A test in `trebi` decodes each fixture into both and compares. `Anchor` (`Find`, `Empty`) and `CommentState` (`Valid`) moved with their methods, because the methods are pure.

## Release steps

1. Merge the change and run `pnpm check` in `elements/`.
2. Bump `elements/package.json`, run `pnpm build && node scripts/pack.mjs`, and commit `elements/packs/`.
3. Tag `vX.Y.Z` and push the tag. `release.yml` checks that the tag, `package.json`, and the manifests agree, then attaches `trebi-artifacts_X.Y.Z.tar.gz`, `SHA256SUMS`, and the three pack manifests.
4. In `trebi`, bump `require github.com/trebi-ai/trebi-artifacts vX.Y.Z` and release `trebi`.
