# trebi-artifact/1

This document is the published contract between the page of an artifact (`trebi.js`, in a sandboxed frame), the host shell that shows it (`ArtifactHost` in `trebi-ui`, the share page), and `trebid` (`internal/artifacts/bridge.go`). The fixtures in this directory define the exact JSON. `TestContractFixtures` in `bridge_test.go` decodes each fixture into its Go type and writes the same JSON back. A change is a coordinated release: change `trebi` first, then copy the fixtures byte-identical to `trebi-cloud`.

The public host page of `trebi-artifacts` has its own contract in `HOST.md`: the config at the marker, the bridge routes that it may call, and the page isolation rule.

The page never reaches `/v1`. The page posts frames to the host with `postMessage`. The host calls the daemon and posts the answer back. The daemon never talks to the page. A page of an app has no host shell: it calls the bridge of its app itself (see "App pages").

## Frames

Each frame is a JSON object with `v` (always `"trebi-artifact/1"`) and `type`. A reader decodes `v` first and refuses a frame with another `v`. A reader ignores a field that it does not know.

| Type | Direction | Fields |
|---|---|---|
| `hello` | page to host | `runtime` (the page runtime and its version, for example `trebi.js/1`) |
| `ready` | host to page | `artifact {id, version, title, type}`, `capabilities`, `viewer {kind, id}`, `params` |
| `request` | page to host | `id`, `capability`, `method`, `args` |
| `response` | host to page | `id`, `result` |
| `error` | host to page | `id`, `error {code, message, details}` |
| `event` | both | `name`, `data` |
| `cancel` | page to host | `id` |

- `id` is a string that the page chooses. It is unique for each open request. A `response` or an `error` carries the `id` of its request.
- `hello` is the first frame. The page sends it again until it gets `ready`. The host sends no other frame before `ready`.
- `capabilities` lists only the capabilities that `trebi.json` declares. A page of a doc (`type: doc`) also has `comments` and `user` with no declaration. A page of an app description (`trebi-app/1`) also has `user` with no declaration. `trebi.use(name)` returns null for any other name. A request for a capability that is not in the list gets `not_declared`.
- `viewer.kind` is `owner`, `share`, `export` or `network`. A share reader and a `network` viewer get no `comments` and no `ask`. A handler must refuse a write of a share reader when the data is not its own: the reader writes only its own viewer data (the rule for the `shared` scope of `db`).
- `error.error` has the shape of the `/v1` error object. `details` is optional.
- A `cancel` frame withdraws the request. The host answers no more for it. A call that the daemon already runs can still finish.
- An `event` has no answer.

### Events

| Name | Direction | `data` |
|---|---|---|
| `dataset.changed` | host to page | `{dataset, version}` |
| `access.changed` | host to page | none |
| `theme` | host to page | `{mode}`, `light` or `dark` |
| `params` | host to page | `{<name>: <value>}`, the new values of the params |
| `page.ready` | page to host | none; the page drew its first view. The page sends it once for each load |
| `page.error` | page to host | `{message, stack?}` |
| `canvas.open` | page to host | `{board}`, the path of a board: the canvas viewer shows this board in Play; see "Canvases" |
| `canvas.close` | page to host | none; Play ended, and the viewer shows the canvas |
| `canvas.play` | host to page | `{board?}`: the viewer starts Play at this board, or moves Play to it. With no board, Play starts at the first board |
| `canvas.stop` | host to page | none; the viewer ends Play |
| `canvas.link` | board page to viewer | `{href}`, the absolute URL of a link to another file of the bundle that the person clicked |
| `canvas.step` | board page to viewer | `{by}`, 1 or -1: the person pressed the right or the left arrow key |
| `comment.focus` | both | `{comment}` or `{block}`: the person clicked a comment mark or a block. From the host to a page, `{comment}` scrolls the page to the pin of that comment and gives the pin the focus |
| `comments.changed` | host to page | none; the page asks `comments.list` again |
| `snapshot` | host to page | `{request, blocks?}`: make an image of each element block, or of the listed blocks |
| `snapshot.result` | page to host | `{request, images: {<block id>: {png?, svg?}}}`; `png` is base64 text, `svg` is SVG text |
| `files.changed` | host to page | `{paths}`, the files of the folder that changed. The canvas viewer sends it to the frame of a board that sent `page.live`, with the path of that board |
| `page.scroll` | page to host | `{x, y, anchor?}`, the scroll position of the page |
| `scroll.restore` | host to page | `{x, y, anchor?}`, the scroll position to restore after a reload |
| `page.live` | page to host | `{patch}`, the page can patch itself in place; see "Live patch". board.js sends it to the canvas viewer |
| `page.patched` | page to host | `{changes: [{kind, label, target}], board?}`, what a patch changed. The canvas viewer sends it with `board` and a first change of kind `board` whose label is the title of the board |
| `page.remount` | page to host | `{anchor?}`, the page cannot patch: the host, or the canvas viewer for a board, makes a new frame |
| `live.jump` | host to page | `{target}` or `{board}`: show this change. The canvas viewer centers the board |
| `comment.mode` | host to page | `{on}`: comment mode is on or off. On, the page takes the element, the text, the pixel or the region that the person picks |
| `comment.pick` | page to host | `{anchor, live?, snapshot?}`: the place that the person picked for a comment. A click on an element gives `element`. A selection of text gives `quote`, `prefix`, `suffix`, and the `element` of the block. A click on a picture gives `point`, with the `element` of the picture. A drag gives `region`, with `image` and `under`. The canvas viewer gives `canvas` for a click on the empty surface and `board` for a click on the label of a board. A doc gives `block` for a click on a block. A board in Play sends the pick to the canvas viewer, which adds `board` and sends it to the host. `live` is true when a page has a script of its own or a `t-*` element, so its state can differ from its file: the host then asks for `comment.snapshot`. The canvas viewer adds the `snapshot` that the frame of Play answered. A page also sends `viewport`, the size of its frame; a board has the size of the canvas |
| `comment.pins` | host to page | `{pins: [{id, n, num, state, anchor, match?}]}`: one pin for each thread that can show on the page, with the id, the state and the anchor of its root. `n` is the version of the anchor, `num` the number of the thread in the tray, and `match` the stored row of the anchor in the version on screen ("Anchors in a new version"). A resolved thread and a thread whose anchor is missing have no pin. The canvas viewer sends the pins of a board to its frame to get their boxes |
| `comment.key` | page to host | `{key}`: `c` or `Escape`, a key that the person pressed in the frame. A plain `c` outside a text field gives `c`. Escape in comment mode gives `Escape`. The canvas viewer sends the keys of a board in Play to the host |
| `comment.probe` | canvas viewer to board page | `{x, y, pick?, zoom?}`: the pointer is at this point of the board, in its pixels. With no `pick`, the board answers `comment.hit`. With `pick`, it answers `comment.pick` with a `point` anchor on a picture, else an `element` anchor. `zoom` is the zoom of the canvas: the loupe of the board keeps its size on the screen. A point outside the board hides the loupe |
| `comment.hit` | board page to canvas viewer | `{box?}`: the box of the element at the point, in the pixels of the board. There is no box when the point is on no element |
| `comment.boxes` | board page to its parent | `{boxes: {<id>: Box}}`: the box of the element of each pin that the page has, by the id of the pin. The box of a pin of a pixel is 1 px at the pixel, and the box of a pin of a region is the region. The canvas viewer draws its pins there. The host page ignores it |
| `comment.region` | canvas viewer to board page | `{box}`: a person drew this region on the board, in its pixels. The board answers `comment.under` |
| `comment.under` | board page to canvas viewer | `{under, image?}`: the top elements that are fully in the box and whose parent is not, at most 8, as `ElementAnchor`. `image` is the `ImageBox` of the picture under the top left corner of the box |
| `comment.snapshot` | host page, or canvas viewer in Play, to a frame | none: the frame answers `comment.snapshotted` |
| `comment.snapshotted` | frame to its parent | `{html}` or `{skipped: "too_large"}`: the HTML of the document as it is on the screen, or nothing when it is over 2 MiB (2097152 bytes) |
| `comment.anchored` | page to host | `{reports: [AnchorReport]}`: the anchors of the pins as the page measured them. A page posts it one time for each load. The canvas viewer forwards the reports of a board with `board` on each anchor, and the host posts them to `POST <comments.url>/anchored` |

### Live patch

A plain page with `live.js` fetches its own entry at `load` with `cache: "no-store"`, keeps that source as its baseline, and sends `page.live {patch: true}`. From then on the host page sends `files.changed {paths}` to the page instead of loading the frame again. The page fetches its entry again, compares the two sources, and changes only the blocks that differ. A change of a stylesheet swaps the link; a change of an image refreshes its source. A change of a script, of a data file, or a block that the page cannot find in its live DOM gives `page.remount {anchor}`: the host makes a new frame and sends `scroll.restore` with the anchor, so the view returns to the same element, not to the same pixel.

`anchor` is `{path, id?, text?, offset}`: `path` is a child-index path from `body` (for example `0/2/5`), `id` the id of the element, `text` the first 64 characters of its text, and `offset` its top in pixels from the top of the viewport.

The host never sends page content to the page: the page fetches its own files. On `page.patched` the host shows an "Updated" pill with the labels of the changes; its Show button sends `live.jump` with the `target` of a change, and the page scrolls to it. For a board the pill names the board, and Show sends `live.jump` with `board`.

A board of a canvas does the same: `board.js` reads the source of the board at `load`, sends `page.live` to the canvas viewer, and patches the board on `files.changed`. A board whose `<html>` has `data-dc` leaves `files.changed` to its own runtime (OVERSIRE-1009).

A host may show a loading indicator until `page.ready` arrives, or until the `load` event of the frame. A page with no `trebi.js` never sends `page.ready`. The doc viewer sends it after its blocks settle (at most 10 seconds), the canvas viewer after `canvas.json` and the first frames load (at most 3 seconds), `board.js` at `load`, and `trebi.js` at `load` for other pages. A page whose `<html>` has `data-trebi-ready="manual"` sends it itself. A host that does not know an event ignores it.

The host sends `dataset.changed` when the bus event `artifact.data_changed` arrives. The host sends `access.changed` when the bus event `artifact.updated` arrives for a change of the access. A page that reads `access.changed` asks `connectors.list` again. The host sends `comments.changed` when the bus event `artifact_comment.created`, `artifact_comment.updated`, or `artifact_comment.deleted` arrives.

## Methods

A `request` names a `capability` and a `method`. `args` is the object of the table below. A method with no args has no `args` field. `result` is the object of the answer.

| Capability | Method | Args | Result | Handled by |
|---|---|---|---|---|
| `connectors` | `call` | `{connection, operation, input?, save_as?, display?}` | the `CallResult` of the operation (`format`, `output`, `text`, `rows`, `took_ms`) | daemon |
| `connectors` | `list` | none | `{operations: [{connection, operation, label, write, access, gate}]}` | daemon |
| `db` | `get` | `{collection, key}` | `{record}`; `record` is null when the key does not exist | daemon |
| `db` | `put` | `{collection, key, doc, if_revision?}` | the record | daemon |
| `db` | `list` | `{collection, after?, limit?}` | `{items, next_after?}` | daemon |
| `db` | `delete` | `{collection, key}` | `{deleted}` | daemon |
| `ask` | `ask` | `{prompt, data?, format?}` | `{text?, json?, took_ms}` | daemon |
| `data` | `list` | none | `{datasets: [Dataset]}` | daemon |
| `data` | `refresh` | `{dataset, inputs?}` | the dataset version | daemon |
| `data` | `append` | `{dataset, columns, rows}` | the dataset version | daemon |
| `downloads` | `save` | `{name, mime, content_base64}` | `{name, bytes}` | host alone |
| `assets` | `put` | `{name, mime, content_base64}` | `{path}` | daemon |
| `assets` | `list` | none | `{assets: [{path, name, mime, bytes}]}` | daemon |
| `comments` | `list` | `{version?, state?, all_versions?}` | `{comments: [Comment], batches?: [Batch]}` | daemon |
| `comments` | `add` | `{anchor, text, parent_id?, send?}` | the `Comment` | daemon |
| `log` | `log.write` | `{lines: [Line]}` (see "Page log") | `{accepted}` | daemon |
| `user` | `get` | none | `{name, role, person?, guest?}`; `role` is `owner`, and `viewer` on a share; a page of an app gives `admin`, `member` or `guest`, the person name, and `guest: true` when no person matches | daemon |

- `trebi.json` declares each collection: `capabilities.db.collections.<name>.scope` is `shared` (the default) or `viewer`. A call for another collection gets `not_declared`. A document is at most 64 KiB; an artifact holds at most 10,000 documents and 16 MiB, else `too_large`.
- A record is `{collection, key, doc, revision, updated_at}`. The viewer of a record comes from the content link, never from a frame.
- `if_revision` on `db.put` must match the stored revision, or the call fails with `conflict`. The value 0 means that the document must not exist.
- `format` of `ask` is `text` (the default) or `json`. With `json`, the result has `json` and no `text`.
- `ask` runs the harness of the owner agent with no tools (the default harness for the assistant). The prompt and the data are at most 256 KiB together, else `too_large`. The limit is 10 asks each minute and a daily token cap for each artifact, else `rate_limited`. A harness that reports no token count is not counted. A model failure, or an answer that is not JSON for the format `json`, gives `operation_failed`. A daemon with no usable harness gives `unavailable`.
- `access` of an operation is `pending`, `allowed` or `denied`. `gate` is the state of the operation of the connection: `on`, `ask` or `off`.
- `display` of `connectors.call` has the hints `subject` and `before` for the confirm dialog. They are text from the page. The host never trusts them for a decision.
- `save_as` names a dataset that keeps the rows of the result.
- Reads of the rows of a dataset use the content link directly and have no method.

## App descriptions

An app description is a `trebi.json` with `"schema": "trebi-app/1"` and `"kind": "app"`. It has `title` (1 to 80 characters), `description`, and `entry`, and it can have `views` (a list; see "Views page"), `icon`, `capabilities` (`connectors`, `ask`, `db`, `chat`, and `notify` only, where `ask` is `true` or `false`, and `chat` and `notify` are objects; see "App chat"), and the app blocks `runtime`, `tools`, `service`, `data`, `access`, `skill`, `secrets`, `records` (an object of record types; see "App records"), `design` (the look of the app), and `schedules`, `reminders`, and `on` (lists that only `trebi` checks). It has no `type`, `elements`, `datasets`, `params`, or `report`. An app with a list of `views` that is not empty needs no `entry`. The report of `Check` then has the entry `""` and the tier `C`. The page host core accepts the envelope only: it sets the kind of the bundle to `app` and keeps each app block as it is. Only `trebi` reads the app blocks and checks their rules. A page, a doc, or a canvas that uses an app key, and a manifest with another schema, get 422 `invalid`. The fixtures are `manifest/valid/app-*.json`, `manifest/invalid/app-*.json`, and the bundle of `check/app-bundle/`.

`design` is an object with four optional fields, for example `{"color": "teal", "icon": "wallet", "short_name": "Money", "theme": "auto"}`. Only `trebi` checks the fields. `color` is a palette name or `#rrggbb` (default `indigo`). `icon` is a glyph name of the icon set or `file:<path>` of an SVG file of the bundle (default `layout-grid`). `short_name` is the name under the Home Screen icon, 1 to 12 characters (default: the title, or its first word, cut at 12). `theme` is `auto`, `light`, or `dark` (default `auto`). The look that shows also uses the setting of a person, which wins field by field. `app-design/accents.json` has the palette: the light and dark colors of each name, and the surfaces that they sit on. `app-design/icons.json` has the icon set: the nodes of each glyph on a 24×24 grid, with stroke 2 and round caps and joins (from Lucide; see `app-design/LICENSE-lucide.txt`). The top-level `icon` is only the tab of the host page. An app address does not read it.

## App look files

Trebi makes these files from the look and serves them under `/apps/<name>/`.

| Path | Content | Size |
|---|---|---|
| `_trebi/icon.svg` | The tile: a rounded square in the light `primary`, the glyph in `primary_foreground` | 512 viewBox |
| `_trebi/icon-32.png` | The tab icon | 32×32 |
| `_trebi/apple-touch-icon.png` | The iPhone and iPad Home Screen icon: a full square with no transparency | 180×180 |
| `_trebi/icon-192.png`, `_trebi/icon-512.png` | The Android and desktop install icons | 192, 512 |
| `_trebi/icon-maskable-512.png` | The Android adaptive icon: the color to the edges, the glyph in the safe circle of radius 40 % | 512 |
| `_trebi/manifest.webmanifest` | `id`, `name` (the title), `short_name`, `start_url` and `scope` (`"../"`), `display` `standalone`, `theme_color` (light `primary`), `background_color` (light background), and `icons` (four PNG icons, with `purpose`) | JSON |
| `_trebi/design.css` | `--t-primary`, `--t-primary-foreground`, `--t-accent-soft`, and `--t-chart-1` for the dark and light themes, with a doubled `:root` so that it wins over `defaults.css` | CSS |

Trebi adds these tags after the `<head>` start tag of each HTML file of the bundle that it serves, or at the start of a document with no `<head>`. The links are relative.

```html
<link rel="icon" href="_trebi/icon.svg" type="image/svg+xml">
<link rel="icon" href="_trebi/icon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="_trebi/apple-touch-icon.png">
<link rel="manifest" href="_trebi/manifest.webmanifest">
<meta name="theme-color" content="<light primary>">
<meta name="apple-mobile-web-app-title" content="<short_name>">
<link rel="stylesheet" href="_trebi/design.css">
```

A page with its own `rel="icon"` or `rel="manifest"` gets no second tag of that kind. When `theme` is `light` or `dark` and the `<html>` start tag has no `data-theme`, Trebi adds `data-theme`. A route of the service of the app gets no change.

## App pages

Trebi serves a page of an app at the address of the app, `/apps/<name>/`. The page is the top window: no host shell frames it. So the page runtime calls the bridge of the app itself with `fetch`, on the same origin. Only the apps listener answers this route. It is never a `/v1` route.

| Method | Path | Request | Answer |
|---|---|---|---|
| POST | `/apps/<name>/_trebi/bridge` | `{hello}` (`app-bridge-call.hello`) or `{request}` (`app-bridge-call.request`) | 200, a `ready` or a `response` frame |

- The body has the shape of `bridge-call` with no `cap`. The app knows the person from the request, so the page needs no content link. The `Content-Type` is `application/json`. The route takes no other content type. It refuses a request whose `Sec-Fetch-Site` is set and is not `same-origin`.
- The runtime uses this route when `location.pathname` starts with `/apps/<name>/`, or with `/m/<machine>/apps/<name>/` when the Trebi app opens an app of a paired machine. Each other page keeps `postMessage`.
- The answers are the ones of "Host to daemon": 202 for a held call, and the error envelope for a failure. The runtime makes the frames `error.held` and `error` from them.
- `viewer.kind` is `network` for a person of the private network of the machine, and `viewer.id` is `tailnet:<login>` (`ready.network`). On the machine itself the viewer is `owner`. `user.get` gives the name, the role and the person of the viewer (`response.user.get.network`). `viewer.id` of a `user.get` on an app page can also be `person:<name>` or `guest:<login>`.
- A page of an app description has `user` with no declaration, as a page of a doc has it. `trebi-app/1` admits only `connectors`, `ask`, `db` and `chat`, so `data`, `assets` and `comments` give `not_declared`.
- A `network` viewer is a guest, as a share reader: no `ask` and no `comments`. A connector write gives `not_picked`, and a connector read passes. `db` reads and writes pass in both scopes. The scope `viewer` keeps the records of each viewer apart.
- A page of an app with `records` has `db` with no declaration. A collection is a record type, a key is a record id, and a `doc` is the `fields` object of the record (`response.db.get.records`). `revision` and `updated_at` are those of the record. `db.put` replaces all fields: an absent field gets no value. `db.list` goes in id order, and `after` is an id. A failed check is `invalid` with the fields `doc.<field>`. The 16 MiB and 10,000-document limits do not apply.\n- The page has no host that shows the confirm dialog. A write that needs the approval of the person gets the error frame `confirm_required`. Its `details` is the `Confirm`. The owner sets the operation to allow on the page of the connection.
- The page gets no host event: no `theme`, `params` or `access.changed`. The theme follows `prefers-color-scheme`. The events of the page reach nobody.
- The runtime answers `downloads.save` with a download link. A file over 64 MiB gives `too_large`. Nobody can ask the person, so the fourth save in one minute gives `rate_limited`.

### The app around an app page

The compact app can frame an app page. The page then talks to its parent with `postMessage`. The `frame-ancestors` rule of the app page limits who the parent can be. Each message of the page has `trebi: "page"`, and each message of the host has `trebi: "host"`. The page takes a message from its parent only. The page sends to the origin `*`.

| From | Message | Meaning |
|---|---|---|
| page | `{trebi: "page", type: "ready"}` | The page listens. The host answers with `hello` after each `ready`, also after a reload |
| host | `{trebi: "host", type: "hello", agent}` | `agent` is true while the host shows its own chat with an agent. The host can send it again with a new value |
| page | `{trebi: "page", type: "actions", view, actions}` | After each `hello`, each route change and each action change. `view` and `actions` have the shape of `chat.attach` |
| host | `{trebi: "host", type: "run", call_id, name, input?}` | Run one page action |
| page | `{trebi: "page", type: "result", call_id, ok, output?, error?, undo?}` | The answer of `run`. `undo` says that the page can undo the action. A failed action gives `ok: false` with `error` |
| host | `{trebi: "host", type: "undo", call_id}` | Undo the action of that call. It has no answer |
| host | `{trebi: "host", type: "reload"}` | The app has a new version. The page loads again and keeps its route. It waits while a `t-sheet` with a form is open |

- While `agent` is true, `t-chat` is hidden. It starts no chat and no attach.
- A reload removes the undo of the calls before it.

## Views page

`views` shows an app with no page code. Trebi serves the static file `app@1/views.html` of the pack as the page of an app that has `views` and no `entry`. It puts the config at the marker `<!--trebi:app-->`, as one `<script type="application/json" id="trebi-app">` element. The text of the element escapes each `<` as `\u003c`. The config is `{title, icon?, views}`. `views` is the list of the description, and `app@1/schema/views.schema.json` owns its shape. A view has the id of its `id` key, or else its `name` in lower case with `-`. The page reads and writes records through the records routes of the app (see "App records").

| Hash | What it shows |
|---|---|
| `#/<view>` | The screen of the view. With no hash, the first view |
| `#/<view>/<id>` | The record in the detail pane, with Edit and Delete |
| `#/<view>/new` | The form of a new record in a sheet |
| `#/<view>/<id>/edit` | The record, with its form in a sheet |

A link to a record of a type that no view shows has the name of the type in place of `<view>`.

## Page log

An app page writes its lines to the log of the app with the method `log.write` of the capability `log` (`request.log.write`, `response.log.write`). Each page of an app description has `log` with no declaration. A `network` viewer has it. The `ready` frame of a share and of an export does not list it, and the runtime sends nothing. Each page that is not of an app description has no `log`: a call gives `not_declared`.

- A call has at most 20 lines. A line is at most 2 KiB: the UTF-8 bytes of its compact JSON, with no HTML escapes. A page sends at most 60 lines in each minute. A call over a size limit is `invalid`, and a page over the rate gets `rate_limited`. `accepted` is the count of the lines that the log took.
- A line is `{ts, level, event, msg?, trace?, err?, stack?, url?, fields?}`. `ts` is RFC 3339 in UTC. `level` is `debug`, `info`, `warn`, or `error`. `event` is `noun.verb`. `trace` is the `X-Trebi-Trace` of the answer that the line is about. `url` is the path and the hash of the page, with each id cut and no query. `fields` is an object.
- A page sends no record content and no input values. The runtime writes `‹hidden›` for each field whose key has `password`, `secret`, `token`, `authorization`, `cookie`, or `api_key`, in any case.
- The runtime writes these lines by itself: `page.error` (a script error or an unhandled rejection, with `err` and `stack`), `bridge.fail` (a failed bridge call, with `capability`, `method`, and `code`), `fetch.fail` (a call to the app address with no answer or a status of 500 or more, with `method`, `path`, and `status`), and `log.dropped` (`count` lines that the rate limit dropped).
- The page code writes with `log.debug|info|warn|error(event, fields?)`. `fields.msg` becomes `msg`. An `Error` value in `fields` becomes `err` and `stack`. The runtime sends the lines each 2 s, at 20 lines, and when the page hides. A failed send makes no line.

## App chat

An app with `capabilities.chat` can chat with an AI. The page calls the methods of the capability `chat` through the bridge of the app (see "App pages"). Each `method` has the prefix `chat.`, for example `{"capability": "chat", "method": "chat.send"}`. Only the apps address has a chat. The page host core checks only that `capabilities.chat` is an object. `trebi` checks its fields.

| Method | Args | Result | Errors |
|---|---|---|---|
| `chat.options` | none | `{options: [{harness, label, status, models, efforts}], default?, fixed?, tools}` | |
| `chat.open` | `{thread?, harness?, model?, effort?, title?}` | the thread `{thread, title, harness, model?, effort?, status, updated_at}` | `not_allowed`, `unavailable`, `invalid` |
| `chat.send` | `{thread, text, data?, idempotency_key?}` | `{turn, delivery}` | `not_allowed`, `rate_limited`, `unavailable`, `invalid`, `too_large` |
| `chat.interrupt` | `{thread}` | `{}` | `not_allowed` |
| `chat.answer` | `{thread, permission_id, decision}` | `{}` | `not_allowed`, `invalid` |
| `chat.threads` | none | `{threads: [thread]}` | |
| `chat.history` | `{thread, after?, limit?}` | `{frames: [frame], next}` | `not_allowed`, `invalid` |
| `chat.close` | `{thread}` | `{}` | `not_allowed` |
| `chat.attach` | `{thread, actions, view?}` | `{attach_id}` | `not_allowed`, `invalid`, `too_large` |
| `chat.page_result` | `{thread, call_id, ok, output?, error?, undo?}` | `{}` | `not_allowed`, `invalid`, `too_large` |

- Each method can also give `not_declared` (no chat in the manifest) and `pending_access` (the approval of the chat waits).
- `status` of an option is `ready`, `not_installed`, `login_required`, `not_configured` or `unsupported`. `fixed` is true when an agent sets the choice. `tools` is `none`, `read` or `change`.
- `text` of `chat.send` is 1 byte to 16 KiB, and `data` is at most 64 KiB. `delivery` is `prompted`, `steered` or `held`, or `""` for a repeated `idempotency_key`.
- `decision` of `chat.answer` is `allow_once` or `deny`.
- `limit` of `chat.history` is 1 to 500 (default 200). `after` is a `seq`.

The stream of a thread is `GET /apps/<name>/_trebi/chat?thread=<id>&after=<seq>`. It gives server-sent events with `event: chat`, each with one frame as its data, and a `: ping` comment each 15 s. The fixtures of the frames are in `chat/`.

- A frame is `{seq, type, turn?, at?, …}`. `type` is `user` (`text`), `assistant` (`text`, `delta?`), `tool` (`tool {id, name, label?, status, kind?, effect?, input?, output?}`), `permission` (`permission {id, tool, label?, question, options}`), `answer` (`answer {permission_id, decision, by}`), `usage` (`usage {input, output, model?}`), `result` (`result {subtype, is_error}`), `error` (`error {code, message}`), `status` (`status`) or `page_action` (`page_call {call_id, attach_id, name, input?}`).
- `kind` of a tool is `record`, `api`, `tool` or `page`. `effect` is `read`, `write`, `destructive` or `view`. `label` is the plain title of the operation.
- A frame with the `seq` 0 is live only: a delta or a `page_action`. `chat.history` never has it.
- To reconnect, follow again from the last `seq` that is not 0.

Viewers:

- The owner can use all methods.
- A `network` viewer needs `network` in the chat block, else `not_allowed`. The viewer sees only their own threads, and `tools` is `read` at most. `chat.answer` gives `not_allowed`, and the viewer gets no `permission` frame.
- Only the owner gets `input` and `output` of a tool.
- A thread of another viewer and a choice outside the options give `not_allowed`.
- The send rate, the daily cap and a full pool give `rate_limited`. No ready harness gives `unavailable`.
- A share reader and an export have no chat. The route refuses a run token.

Page actions:

- A page action changes only what the open page shows. It never saves data.
- `chat.attach` gives the actions of the page and its `view`, for example `cars` or `car/01J…`. An action is `{name, title, description?, input?}`. `name` matches `^[a-z][a-z0-9_]{0,31}$`, `input` is a JSON Schema of at most 8 KiB, and a page has at most 32 actions.
- The last attach of a thread wins. A page runs only a `page_action` frame with its own `attach_id`.
- The page answers with `chat.page_result` within 10 s, else the call fails with `page_timeout`. With no attached page, the call fails with `page_closed`.
- `output` is at most 16 KiB. `undo` says that the page can undo the action.

## App records

An app with a `records` block has typed records that Trebi stores and checks. The records API has the same paths and shapes under two roots: `/apps/<name>/_trebi/records` on the address of the app, for the page, and `/v1/apps/{id}/records` for agents and the CLI. The fixtures are in `records/`.

| Method and path under the root | Request | Answer |
|---|---|---|
| GET (the root) | none | the types (`records/types`) |
| GET `/<type>` | the list query | a page of records (`records/page`) |
| POST `/<type>` | `{fields, id?}` (`records/write.add`) | 201, the record (`records/item`) |
| GET `/<type>/<rid>` | none | the record |
| PATCH `/<type>/<rid>` | `{fields, if_revision?}` (`records/write.change`) | the record |
| DELETE `/<type>/<rid>?if_revision=N` | none | `{id, removed: true}` (`records/removed`) |
| GET `/<type>/aggregate` | the aggregate query | groups and totals (`records/aggregate`) |
| GET `/apps/<name>/_trebi/live?after=<seq>&records=a,b` | WebSocket, address of the app only | live frames |

- A field of a type is `{name, label, type, required, …}`. An `image` or `file` field can have `max_mb` (the upload limit), and a `file` field can have `accept`: one or more of `image`, `pdf`, `text`, `csv`, `json`, `zip`, `audio`, and `video`. The value of such a field is the path of a file of the app (see "App files").
- A record is `{id, type, revision, created_at, updated_at, title, fields}`. The times are RFC 3339 in UTC with milliseconds. A value of `fields` is the JSON value of its field type, and a field with no value is null.
- A write takes each value as a JSON value or as its text form. A change merges: null clears a field, and an absent key keeps it. An unknown field is `invalid`.
- The list query has `where=<field>:<op>:<value>` (repeat it for AND), `q=<text>` (contains, no case, in the text and long text fields), `sort=-done_on,kind` (at most 3 keys; `id` is always the last key), `limit` (default 50, at most 500), `cursor`, and `count=1` (adds `total`). The ops are `eq`, `ne`, `lt`, `lte`, `gt`, `gte`, `in` (the values split at `|`), `has` (tags), `contains` (text), and `empty` (`true` or `false`). `id`, `created_at`, and `updated_at` take a filter too.
- A page is `{items, next_cursor?, total?}`. The cursor is opaque. It holds the sort values of the last row, its id, and a hash of the query. A cursor of another query, or a cursor that is not valid, is `validation`.
- The aggregate query has `group=<field>[:day|week|month|year]` (0 to 2; a bucket only on a date or a date-time field), `measure=count|sum(f)|avg(f)|min(f)|max(f)` (1 to 5; `sum` and `avg` on a number, money, or duration field), `where` and `q` as for a list, and `limit` (groups, default 500, at most 1,000). Repeat `group` and `measure` for each one. A week bucket starts on Monday, and its key is the date of that Monday.
- An error has the `/v1` envelope `{"error": {"code", "message", "details"}}`:

| Code | HTTP | When |
|---|---|---|
| `not_found` | 404 | No such type, record, or app |
| `invalid` | 422 | A value fails its check. `details.fields`: `[{field: "fields.cost", message}]` |
| `validation` | 400 | A bad query, cursor, or body |
| `conflict` | 412 | `if_revision` does not match. `details.revision` |
| `in_use` | 409 | A remove of a record that a `block` link names. `details`: `{type, field, count}` |
| `needs_approval` | 403 | A change of the tables waits for a person |
| `not_allowed` | 403 | A run whose agent does not use the app |
| `rate_limited` | 429 | The limit of the page. `details.retry_after_ms` and `Retry-After` |
| `too_large` | 413 | A body over 256 KiB |
| `forbidden` | 403 | A page request from another site |

### Live frames

The server sends text JSON frames with `v` = `trebi-artifact/1`. The client sends nothing.

| `type` | Members | Meaning |
|---|---|---|
| `hello` | `app_version`, `seq` | The first frame (`records/live.hello`) |
| `change` | `seq`, `record`, `id`, `action` (`added`, `changed`, `removed`), `revision` | One record changed (`records/live.change`). The page reads the record again |
| `resync` | `seq` | `after` is older than the kept changes (`records/live.resync`). The page reads its records again |

The server pings each 30 s and closes after 60 s with no pong. The close codes are 1012 for a new version and for a stop of Trebi, 1001 for an app that is gone, and 1008 when the viewer lost access. A page closes its socket when it is hidden, and opens it again with `after=<last seq>` when it shows.

The runtime gives a page of an app `trebi.records(type)`, `trebi.recordTypes()`, and `trebi.live({records?, onChange, onResync?})`. `records` and `live` are null on any other page.

## App files

The `image` and `file` fields of a record type keep a file in the data folder of the app. These routes are on the address of the app only.

| Method and path | Request | Answer |
|---|---|---|
| POST `/apps/<name>/_trebi/files?type=&field=` | the file itself as the body, `X-Trebi-File-Name` (URL-encoded) | 201, `{path, mime, size, sha256, width?, height?, name?, created_at, by}` |
| GET `/apps/<name>/_trebi/files/<path>?thumb=256\|1024` | `path` is the value of the field | the file, or its JPEG thumbnail. A small picture gives the original |

A record holds only `path`. An image is JPEG, PNG, WebP, or GIF. A download that is not an image or a PDF has `Content-Disposition: attachment`. The errors have the `/v1` envelope:

| Code | HTTP | When |
|---|---|---|
| `too_large` | 413 | A file over the limit of the field, or a picture over 40 megapixels |
| `unsupported_media_type` | 415 | A kind of file that the field does not take |
| `invalid` | 422 | A broken picture, or a `type` or `field` that takes no file |
| `not_found` | 404 | No such file |
| `not_allowed` | 403 | The viewer cannot write, or cannot read the type |
| `forbidden` | 403 | An upload from another site |
| `rate_limited` | 429 | More than 60 uploads of one viewer in a minute |
| `files_full` | 507 | The files of the app pass their limit |

## App fast copies

For a large record type, Trebi writes a sorted Parquet copy of the records. A page reads it with HTTP range reads. The elements `t-table` and `t-chart` use it above 25,000 records when the view needs single rows.

| Method and path | Answer |
|---|---|
| GET `/apps/<name>/_trebi/snapshots/<name>.json` | `{v, name, version, as_of, rows, schema, sort, file, bytes, change_seq, building}` |
| GET or HEAD `/apps/<name>/_trebi/snapshots/<name>/<version>.parquet` | the file, with ranges |

- `file` is `<name>/<version>.parquet`. With `building: true`, Trebi makes a newer copy. An empty `file` says that there is no copy yet.
- The columns are `id`, one for each field, `<field>_title` after each link field, `created_at`, and `updated_at`. The rows go up by `sort`, with the empty values last. A `tags` value is the JSON text of its list.
- The errors: 404 `not_found` when the type has no copy (fewer than 25,000 records, the copy is off, or the type is too large), 403 `not_allowed` or `forbidden`, and 405 `method_not_allowed`.

## Docs

A doc is a bundle with `trebi.json` `{"type":"doc"}`. The entry is `doc.md` unless the manifest names another `.md` file. `doc.md` is Markdown. A top-level fence whose info string is `t-<element> #<id>` is an element block, for example ```` ```t-chart #revenue ````. The body is JSON: the chart spec for `t-chart`, the attributes for the other elements. An id uses `A-Z`, `a-z`, `0-9`, `_` and `-`, and is unique in the doc. A save that breaks one of these rules gets 422 `invalid`.

- The content link of a doc opens the viewer page of `trebi-artifacts` (`doc.html`, from the `/_t/elements@<major>/` build that the manifest names, else 1) at the root of the link. The viewer reads `doc.md` from the link. When the entry is in a folder, `doc.md` still returns it. The link answers with `Access-Control-Allow-Origin: *`, as for every file of a link.
- The CSP of the doc viewer page starts with `sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox`, so a link in a doc opens a new tab. The host frame of a doc has the same flags. All other files keep `sandbox allow-scripts`.
- `assets.put` saves `assets/<sha8>-<name>` in the newest version and returns the path. The MIME type is png, jpeg, gif, webp, svg, or pdf, else `invalid`. The extension of the file follows the MIME type. A file with the same bytes and name gives the same path. The limit is 20 uploads each minute and `MaxDownloadBytes` for each file.
- An anchor is `{block?, quote?, prefix?, suffix?, board?, element?, point?, region?, image?, under?, canvas?, near?, viewport?}`. `block` alone points at the whole block. `quote` is text. It matches the source with the Markdown marks (`*`, `_`, backticks, `~`, link syntax) left out and with spaces folded. `prefix` and `suffix` tell equal quotes apart. With `block` set, the quote must be in that block.
- `board` is the path of a board of a canvas. `element` is `{oid?, id?, path?, tag, text?, box?}`. It points at an element of a page. `path` is a CSS path with steps from `body`, joined by ` > `: each step is a lower-case tag name, plus `:nth-of-type(k)` when the parent has more than one child of that tag (k starts at 1). A path has no class, no id and no attribute, for example `main > section:nth-of-type(2) > button`. The path skips the nodes that the host adds: the scripts of the library and the layer of the pins. `tag` is the tag name. `text` is an excerpt of at most 80 characters, with the spaces folded. `box` is its rectangle `{x, y, w, h}`, in pixels of the document of the page or of the board.
- The kind of an anchor is `point` when `point` is set, `region` when `region` is set, `canvas` when `canvas` is set, `text` when `quote` is set, `element` when `element` is set, `board` when `board` is set and `block` is not, and `block` else. A text anchor of a page can have the `element` of the block that holds the quote.
- `point` is a pixel of a picture: `{path?, src?, natural, x, y, fx, fy}`. `path` is the picture in the bundle, from its root, and `src` the URL of a picture that is not in the bundle. `natural` is `{w, h}`, the size that the browser gives the picture: it follows the EXIF orientation and the density of `srcset`. `x` and `y` are pixels in that size. `fx` and `fy` are the same pixel as a fraction from 0 to 1. The anchor also has the `element` of the `<img>`, so a pin finds the picture.
- `region` is `{x, y, w, h}`, a box in the pixels of the page or of the board. `image` is `{path?, src?, natural, box}`: the same region in natural pixels of the picture where the drag started, clamped to the picture. `under` is a list of at most 8 `ElementAnchor`: the top elements that are fully in the box and whose parent is not.
- `canvas` is `{x, y}`, a position on the surface of a canvas, in its pixels. `near` is the path of the board that is the nearest to it.
- `viewport` is `{w, h}`, the size of the frame of a page at the comment. The daemon renders a crop of a page at that width. The size of a board is in the canvas.
- An anchor is valid when its pixel is inside its picture (`anchor.point`), its region has an area (`anchor.region`), a canvas position has no `element` and no `region` (`anchor.canvas`), and `under` has at most 8 rows (`anchor.under`). The field is in the `invalid` error. `POST <comments.url>` verifies the args of the new comment. A snapshot on a reply is `invalid`, and a snapshot over 2 MiB is `too_large`.
- A comment has `state` `pending`, `open`, `sent`, `addressed` or `resolved`. A pending comment is not sent yet: the user can change it or delete it. A submit sends all pending comments of the artifact as one batch. Its `version` is the version that the page shows: a pending reply can belong to an older version. Each one gets the `batch` id and the state `open`. A comment of the user with `send: true` goes to the owner agent in the artifact chat, and its state becomes `sent`. When the agent answers and names the version with the change, the thread is `addressed`. The root comment then has `addressed`, the number of that version. The user resolves a thread. A reply has `parent_id`, copies the anchor of its parent, and has no replies of its own. `version` is the origin of the comment: the version where the user wrote it. `orphaned` is true when the anchor is not in the version that the page shows. The limit is 30 comments each minute and 10 sends each minute.
- A comment of a viewer of a share is not part of this version of this contract.
- **Anchors in a new version.** `match` is an `AnchorMatch`: `{version, status, anchor?, changes?, check}`. It says where the anchor of a comment stands in the version that the page shows. `status` is `same` (found at the same place, with the same text), `changed` (found, but its text, its box, its picture or its board differs; `changes` holds `text`, `box`, `image` or `board`), `missing` (that version has no such place; `anchor` is absent and `orphaned` is true), or `pending` (a script builds the place, so a page must find it). `anchor` is the locator in that version. `check` is `source` (the files of that version) or `layout` (a page measured the box).
- The source of a version finds an element by its `data-oid` (one element only), its `id`, its `path` (the tag must agree), then its text excerpt (one element of that tag with that text). A quote is in the `element` of the anchor, or else in the body. A block or a quote of a doc is in `doc.md`: a block with other text is `changed`. A pixel or a region on a picture compares the bytes of the picture: the same bytes are `same`, other bytes of the same size are `changed` with `image`, and another size is `missing`. A size that the source cannot read is `pending`. A picture outside the bundle is `same` while the page still names its address. A region with elements under it is `same` when all are there with the same text, `changed` when some are there or a text differs, and `missing` when none is there. A board anchor compares the bytes of its board: the same bytes are `same`, other bytes are `changed` with `board`. A canvas position is always `same`. A page or a board that builds its elements with a script gives `pending` for an element, a text or a region.
- A comment has its `match` for version `in`. With `all_versions`, `comments.list` gives the threads of each version, newest first. A thread of a version after `in` has no `match`. The fixture is `response.comments.list.all.json`.
- A page measures the anchors of its pins and sends `comment.anchored` one time for each load (`event.comment.anchored.json`). An `AnchorReport` is `{comment_id, status, anchor?, changes?}`. The box of an element counts within 2 px on each edge, and on a page only when `viewport.w` of the anchor equals the width of the frame. A pending row takes the status of the page. A row from the source takes its first box: the first layout report wins, and a row from the layout does not change. The host posts the reports with `{version, reports}` to `POST <comments.url>/anchored`.
- A comment has a `crop`: `{state, reason?, w?, h?}`. It is a small picture of the place of the comment with the mark of its anchor on it. `state` is `queued` (the crop waits for a render), `ready` (the crop is an image of `w` by `h` pixels), or `none` (the comment has no crop; `reason` says why). A reply has no crop.
- A new comment can carry a `snapshot`: `{html, board?, viewport}`. It is a copy of the DOM of the page, or of the board, as it was on the screen at the comment: the values of the fields, each canvas as an image, and the open shadow roots, with no script and no attribute of an event. The host uses it to make the crop of a state that the file of the page does not show, then drops it. It is private: no comment, no event and no summary holds it. `html` is at most 2 MiB (`MaxSnapshotBytes`).
- A submit gives the batch: `{id, artifact_id, version, note, comments, author, created_at, delivery?}`. `comments` lists the ids of its comments. The list also has `batches`: the batches of the artifact that have open comments, oldest first. `delivery` is `{state, label, at?}`. `state` is `queued` (the batch waits for a path), `sending` (a path has the batch), or `delivered`. `label` says the state in words. `at` is when the state was set. The tray of the host page shows one line for each batch on its Open tab: "Batch b7 · 3 comments", then the label with a symbol (a clock, an arrow, or a check). The symbol is for the eye only.
- Each `mark[data-comment]` has `data-state` with the state of its comment. A pending mark has a dashed underline.
- Comment mode is for a saved version. The host page sends `comment.mode {on: true}` after its frame loads, and each new frame gets it again. A page with `live.js` or `board.js` loads its picker chunk at the first `comment.*` event. In comment mode, a pointer that moves less than 4 px before it goes up is a click, and the page gets no click. A click on an element posts `comment.pick` with an element anchor: the anchor has the `data-oid` of the element, else its `id`, and its `path`. A click on a picture posts a point anchor with the pixel under the pointer. While the pointer is over a picture, a loupe shows the pixels of the picture at eight times their size, with a cross on the pixel. A drag of 4 px or more that selects text posts a text anchor with 32 characters of the text before the quote and after it, in the block. Any other drag posts a region anchor. `comment.pins` draws one pin for each thread at the right margin of the page, at the height of the anchor. A pin of a pixel sits on the pixel. A pin of a region sits at the top right corner of the region, and the region shows when the pin has the focus. A pin has the number of its thread in the list, a click on a pin posts `comment.focus`, and a resolved thread has no pin. On a canvas, the viewer probes the board under the pointer through its frame, draws the pins inside the box of their board, and adds `board` to each pick. A drag on the surface makes a region on the board with the largest overlap: the viewer sends `comment.region` to the frame of that board and makes the anchor from the answer. A click on the empty surface gives a canvas anchor, and a click on the label of a board, or Enter on a board that has the focus, gives a board anchor. In Play, the viewer asks the frame of an interactive board for a snapshot after each pick. In a doc, a click on a block posts `{block}`, and a selection of text shows a Comment button that posts the text anchor. A plain `c` key outside a text field, and Escape in comment mode, post `comment.key`.
- The fixtures of the picks are `event.comment.pick.json` (an element), `event.comment.pick.text.json`, `event.comment.pick.point.json`, `event.comment.pick.region.json`, `event.comment.pick.canvas.json`, and `event.comment.pick.board.json`. The fixtures of the other events are `event.comment.region.json`, `event.comment.under.json`, `event.comment.snapshot.json`, and `event.comment.snapshotted.json`. The fixture of the crops is `response.comments.list.crop.json`: a comment in each state. The fixture of the batches is `response.comments.list.batches.json`: a batch that waits and a delivered batch.
- A doc with a `report` block in `trebi.json` is a report. On each save, Trebi checks the data file (`data`, default `data.json`) against the JSON Schema (`schema`, default `schema.json`), fills the Go template (`template`, default `report.md.tmpl`) with it, and stores the result as the entry. A save that brings its own entry gets 422 `invalid`. A fence with no id gets one from its element and its place (`#card-1`). Trebi downloads the `https` `image` of each `t-card` into `assets/img-<sha12>.<ext>`, sets `image` to that path, and keeps the address in `image-source`; a photo that fails has an empty `image`.
- The doc viewer sends `page.live {patch: true}` after its first draw, so the host sends it `files.changed` instead of loading the frame again. On a change of the entry (`doc.md`, or the entry of the manifest) the viewer reads the text again and patches the doc block by block: a block that is the same keeps its node and its state, and only the blocks that changed draw again. A change of an image refreshes its source. Each change in `page.patched` has the label of the nearest heading at or before the block, else the block id, and a `target` for `live.jump`: the block id, or an id that the viewer sets on the node. A patch that fails gives `page.remount` with no anchor.
- The host sends `snapshot` before an export. The page answers with `snapshot.result`: an image for each block id that it can draw. The host posts the images with the export request, `POST /v1/artifacts/{id}/versions/{n}/export` with `{format, images?}` where `images` is `{<block id>: {png?, svg?}}`. The host sends `theme` light before it asks.

## Canvases

A canvas is a bundle with `trebi.json` `{"type":"canvas"}`. The entry is `canvas.json` unless the manifest names another `.json` file. `canvas.json` has the shape of the Claude canvas file: `{v, title, boards: {<path>: {x, y, w, h, title, is_interactive}}, order: [<path>], notes: {<id>: {x, y, text, kind, maxW, size}}}`. A reader ignores the other keys.

- Each board is an HTML file of the bundle. `w` and `h` are more than 0 and at most 20,000. Each number is finite. A canvas has at most 200 boards and 500 notes. Each entry of `order` is a board. A board that `order` does not list goes at the end, in path order. A save that breaks one of these rules gets 422 `invalid`.
- `kind` of a note is `title1` (the title of a row of boards) or `note`.
- `size` of a note is its font size in px of the canvas. The text zooms with the boards. A note with no `size` gets 120 px for `title1` and 40 px for `note`.
- `is_interactive` of a board is optional and is `true` or `false`. `true` says that the board has working controls. A board with no `is_interactive` is static. A save with another type gets 422 `invalid`.
- The check gives a warning for a board that runs a script and has no `is_interactive`. A Design board (`.dc.html`) gets none. The warning does not refuse the save.
- The content link of a canvas opens the viewer page of `trebi-artifacts` (`canvas.html`, from the `/_t/elements@<major>/` build that the manifest names, else 1) at the root of the link. The viewer reads `canvas.json` from the link. When the entry has another name, `canvas.json` still returns it. The CSP of the viewer page adds `frame-src <base>`, so the viewer shows each board in a sandboxed frame at `<base><board path>`.
- The viewer has Play. Play shows one board in a frame of the viewer, scaled to fit and never above 100%, with a bar: back to the canvas (Escape), the board title, "n of N", previous, next, and Restart. The order of the boards is `order`. The Play button of the toolbar starts at the first board. The Play button on an interactive board, a double-click on a board, and Enter on a focused board start at that board. The viewer marks an interactive board with the text `Interactive` and an icon on its label, and its Play button shows at all times. A static board has no Play button. A board on the canvas takes no pointer input: a person uses the controls of a board in Play.
- On each change of Play the viewer sends `canvas.open` `{board}` to the host, and `canvas.close` when Play ends. It sends them also for a change that the host asked for. The host keeps the board in its address (for example `?board=`) and checks that `board` is a relative path with no `..`. To show a board after a reload, or after the browser Back and Forward buttons, the host sends `canvas.play` `{board}` or `canvas.stop`. The host does nothing when the board is already in its address.
- On `files.changed`, the viewer reads `canvas.json` again when it is in the paths and keeps the camera. A listed board with a frame that sent `page.live` gets `files.changed` with its own path in that frame: the board patches itself, as a page does, and answers `page.patched` or `page.remount`. The viewer makes a new frame for that board only on `page.remount`, or when the frame did not send `page.live` yet. It forwards `page.patched` to the host with `board`, and the host shows the board in its pill. On `live.jump` with `board` the viewer centers that board: the camera moves only then. A board whose file answers 404 shows a placeholder with the text `Not drawn yet`.
- Each HTML file of a canvas bundle, other than the viewer page, loads `/_t/elements@<major>/board.js`. The script posts to its parent: `canvas.close` on an Escape that the page does not handle; `canvas.step` on a left or right arrow key that the page does not handle, outside a text field; and `canvas.link` `{href}` on a plain click on a link to an `.html` file of the same origin, after it stops the navigation. In Play the parent is the viewer: a link to a board moves Play to that board, and a link to another file of the bundle shows that file in the Play frame. The script also sends `page.ready` at `load`. It sends `page.live` after it reads the source of the board, patches the board on `files.changed`, and on `live.jump` with `target` it scrolls to the target and outlines it. A board in Play has no bridge.

## Datasets

A dataset is a set of Parquet files that the daemon writes. The page reads them with HTTP range reads through the content link. No bridge method reads rows.

- Paths under the content link: `data/<name>/_dataset.json` is the index of the newest data version, and `data/<name>/<path>` is a data file. `<path>` comes from `files[].path` of an index.
- The index is `dataset-index.v1.json`: `v`, `version`, `as_of`, `rows`, `schema`, `partition`, `sort`, `files`, `head`. The index is served with `Cache-Control: no-cache` and an ETag. A reader loads it first.
- A file never changes. The path of a file has a unique id, so a reader that holds an older index still reads its files. A file is `Cache-Control: immutable`.
- A file has `path`, `sha256`, `rows`, `bytes`, and `min` and `max` for each column that has a value. The path of a file in a month partition looks like `month=2026-11/part-<id>.parquet`. `partition` names the rule, for example `month(created_at)`.
- `head` has at most 200 rows and 64 KiB of JSON, in the order of `schema`.
- Files hold Snappy pages, row groups of 65,536 to 131,072 rows, the column index and the offset index. They are sorted by the `sort` column. A file is 128 MiB at most.
- A column type is `string`, `int64`, `float64`, `bool`, `date`, `timestamp`, or `decimal(p,s)` with p up to 18. Every column can be null. In JSON, a date is `YYYY-MM-DD`, a timestamp is RFC 3339 in UTC, and a decimal is text with the full scale.
- A data file answers `Range` with 206 and `Content-Range`. The response has `Accept-Ranges: bytes` and `ETag`. The origin of the sandboxed page is `null`, so every response has `Access-Control-Allow-Origin: *` and `Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length, ETag`. An `OPTIONS` request gets 204 and allows `Range`, `If-None-Match`, and `If-Range`.
- An unknown dataset, an unknown path, or a path with `..` gives 404. A changed or expired link gives 403.
- Connector rows are text. The manifest `columns` gives the types. Else the first 10,000 rows decide, and a blank value is null.

## Host to daemon

The host turns a frame into one HTTP call. The body always has `cap`, the content link token of the page (`Linker.Verify`). The daemon reads the artifact, the version, and the viewer from it. A token for another artifact, or an expired token, gets 401 `unauthorized`.

| Method | Path | Request | Answer |
|---|---|---|---|
| POST | `/v1/artifacts/{id}/bridge` | `{cap, hello}` (`bridge-call.hello`) | 200, a `ready` frame |
| POST | `/v1/artifacts/{id}/bridge` | `{cap, request}` (`bridge-call.request`) | 200, a `response` frame |
| POST | `/v1/artifacts/{id}/bridge/confirm` | `{cap, confirm_id, decision}` (`bridge-confirm`) | 200, a `response` frame for `once` and `always`; 200 `{"decision":"deny"}` for `deny` (`bridge-confirm-denied`); 404 when the confirm expired |

A call that the send gate holds gets 202, not an error envelope. The body has `outbox_id` and `inbox_id` at the top level, as the direct route of an operation has. The host turns it into the frame `error.held`.

The host turns the error envelope of a failed call into `{v, type:"error", id, error:<envelope.error>}`. The envelope has `{"error":{code, message, details}}`. A run token cannot call these routes.

### Confirm

A write that needs the approval of the person gets 409 `confirm_required`. `details` is a `Confirm` (`bridge-confirm-required`): `confirm_id`, `title`, `summary`, `connection`, `connection_label`, `operation`, `operation_label`, `input`, `display?`, `expires_at`. The daemon keeps the call and its input for 5 minutes. The page never sends the input again, so the page cannot change the call after the person decides.

The host shows the dialog. The person chooses one of three:

- `once` runs the call one time.
- `always` runs the call and sets the mode of this artifact to allow. It never changes the gate of the operation of the connection.
- `deny` runs nothing. The host sends the frame `error.denied` to the page.

The dialog shows the values of `Confirm` that the daemon made. It can show `display.subject` and `display.before` as hints, in a separate area. The page cannot draw the dialog or click it.

## Error codes

Each code has a fixture `error.<code>.json`.

| Code | HTTP | Meaning |
|---|---|---|
| `not_declared` | 403 | `trebi.json` does not declare the capability, the operation, the collection, or the dataset. `details`: `{capability, name}` |
| `pending_access` | 409 | The person has not decided the access of this operation yet |
| `not_allowed` | 403 | The person denied the access |
| `denied` | 403 | The person chose not to run this call in the confirm dialog |
| `confirm_required` | 409 | The call waits for the person. The host handles it and never shows it to the page. A host that cannot show a dialog sends the frame |
| `operation_off` | 409 | The gate of the operation is `off` |
| `rate_limited` | 429 | The limit of the artifact is full. `details.retry_after_ms`. The answer has `Retry-After` |
| `held` | 202 | The send gate holds the message. `details`: `{outbox_id, inbox_id}` |
| `refused` | 403 | The contact gate refuses the recipient |
| `invalid` | 422 | The args are not valid. `details.fields` lists `{field, message}` |
| `operation_failed` | 502 | The program of the operation failed. `details`: `{exit_code, stderr}` |
| `unavailable` | 503 | A needed service is not available, for example the model |
| `unauthorized` | 401 | The content link is not valid for this artifact, or it has expired |
| `too_large` | 413 | A size limit. `details`: `{what, limit}` |
| `conflict` | 412 | `if_revision` does not match. `details.revision` is the stored revision |
| `in_use` | 409 | A link of another record blocks a remove. `details`: `{type, field, count}` |
| `needs_approval` | 403 | A change of the record tables of an app waits for a person |
| `page_closed` | 409 | No page is attached to the chat thread |
| `page_timeout` | 504 | The attached page did not answer a page action in 10 s |
| `revoked` | 410 | The share of the content link was revoked |
| `not_picked` | 403 | The owner did not pick this write for a guest viewer: each write of a public share, a write that the share does not list, and a connector write of a network viewer of an app page |

## Host duties

- Give the page the token of the content link in the URL of its frame, and send `ready` only after the daemon answers `hello`.
- Check `event.source` of each message against the frame that the host made. Ignore any other message.
- Handle `downloads.save` with no daemon call. Refuse a file over 64 MiB (67,108,864 bytes) with `too_large`. Ask the person where to save the file. After 3 saves in one minute, ask the person before each next save. A person who declines gives `denied`.
- Send `theme` after `ready` and after each change of the theme. Send `params` after each change of the params.
- Show the confirm dialog (see "Confirm") and send the decision to the daemon.
- Send `access.changed` and `dataset.changed` as in "Events".
- Keep the frame sandboxed with an opaque origin (`allow-scripts`, no `allow-same-origin`). The frame of a doc also has `allow-popups allow-popups-to-escape-sandbox` (see "Docs"). The CSP of the content link allows only that origin for `connect-src`.

## Versioning

The version is the string `trebi-artifact/1`. A change that only adds an optional field, a method, an event, or an error code keeps the version, but it is a coordinated release: change `trebi`, copy the fixtures, then release the host and the page runtime. A reader ignores an unknown event name and an unknown field. A change that removes or renames anything, or that changes the meaning of a field, is a new version `trebi-artifact/2`. A page or a host refuses a frame with a `v` that it does not know. The daemon answers 422 `invalid`.
