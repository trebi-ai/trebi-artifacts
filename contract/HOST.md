# The host page of trebi-artifact/1

A bridged page needs a host. `trebi-artifacts` ships one: `host.html` and
its module `host.js`, in the pack `elements@1`. The host page runs on the
origin of the host, because it must call the bridge. It is the one place
where content from a bundle can come near that origin. `trebi-ui` and
`trebi-cloud` keep their own hosts; this page is the public one, and the
`serve` command of the CLI uses it.

## The config

The server puts the config as JSON at the marker `<!--trebi:host-->`, as
`<script type="application/json" id="trebi-host">`. It escapes `<`, `>`,
`&`, U+2028, and U+2029 in the JSON, so the bundle can never end the
element. The host page has no inline script.

| Field | Type | Meaning |
|---|---|---|
| `v` | `1` | The version of the config. |
| `page` | string | The content link of the page, `/a/<cap>/` plus the entry path when the entry is in a folder. The host frames it. |
| `cap` | string | The token of the content link. It goes into every bridge call. |
| `bridge` | string? | The URL of the bridge route. It may hold `{id}`, which the server replaces with the artifact id. The default is `/bridge`. |
| `ready` | `Ready`? | The answer to `hello` of a page with no bridge. |
| `title` | string | The title of the artifact. The page shows it as text. |
| `type` | `Kind` | `app`, `doc`, `canvas`, or the kind of a plain page. |
| `frames` | bool | The page shows the files of its link in frames (a canvas). |
| `popups` | bool | A link of the page opens a new tab (a doc). It adds the popup flags to the sandbox. |
| `reload` | string? | The URL of an SSE route. `event: files` with `{paths}` goes to a canvas as `files.changed`, and to a plain page that sent `page.live`; when `trebi.json` is in the paths, the host page loads again in full. For other kinds, the host loads the frame again with `live=1` and sends `scroll.restore` with the last `page.scroll`. A plain message with no event name loads the frame again. `event: tree` with `{"<path>": "<mark>"}` holds the files at the start of a connection; the paths that differ from the last tree act as a `files` event. `event: timeline` with a `Timeline` draws the version picker, the pill, and "Go to latest" again. |
| `state` | `HostState`? | `live` or `waiting`. Absent means a saved version. It sets the mark of the tab, the prefix of the title, and the version chip. A page with a `timeline` takes the state of its tab from the timeline. |
| `n` | int? | The number of the version. |
| `of` | int? | The number of saved versions of the artifact. Absent or `0` means not known. |
| `icon` | string? | A data URL of the picture of the tab, made from the `icon` file of the manifest (PNG, SVG, ICO, or WebP, at most 64 KiB). When it is absent, the tab shows the mark of the state. |
| `export` | `Export`? | The export route of the host: `url` (the route, with the id of the artifact in place of `{id}`) and `formats` (the formats that the route answers, in the order of the menu). Absent hides the Export control. |
| `share` | `Share`? | The share route of the host: `url` (the route, with the id of the artifact in place of `{id}`), `version` (the number of the open page, for "Only v<n>"), and `scopes` (each `{scope, label, detail?, available, reason?}`; a scope that is off shows its reason and has no button). Absent hides the Share control. |
| `session` | `Session`? | The route of the linked agent session: `url` (the route, with the id of the artifact in place of `{id}`). The page reads the link with `GET <url>`, lists the sessions with `GET <url>/sessions`, and sets or clears the link with `POST <url>`. Absent hides the session chip. |
| `comments` | `Comments`? | The comments route of the host: `url` (the route, with the id of the artifact in place of `{id}`), `version` (the number of the open page; `0` is a state in progress), and `crop` (the route of the crop of a comment, with `{comment}` in its place, for example `/artifacts/<token>/comments/{comment}/crop.png`). Absent hides the Comment control. Absent `crop` means no thumbnails. |
| `switch` | string? | The address of the other view of the artifact: the live draft when `state` is absent, the newest saved version when `state` is `live` or `waiting`. Absent hides the Live control. A `timeline` hides it too. |
| `timeline` | `Timeline`? | The version picker of the page: `versions` (the saved versions, newest first, each `{n, at, by?, label?}`; `[]` when the artifact has no version) and `changed` (the count of files of the newest state that differ from the newest version; each file counts when there is no version). It hides the version chip and the Live control. Absent keeps them. |
| `follow` | bool? | `true` on a page that shows the newest state: `files` events reach the page, and the frame gets `?live=1`. Absent is a fixed view of one version: a `files` event changes nothing in the frame, and the page uses only the `timeline` events. |
| `version_url` | string? | The address of the page of one version. `{n}` is the number of the version. Absent gives the picker no row for a version, and `freezeAt` does nothing. |
| `latest_url` | string? | The address of the page that follows the newest state. It is the row "Latest" of the picker, the button "Go to latest", and the button "Show" of the pill. |
| `snapshot` | string? | The route that saves the newest state as a version. The page posts `{}` to it. Absent makes `snapshotNow` reject. |

The fixtures are `host-config.json` (with `bridge`), `host-config.static.json` (with `ready`), `host-config.export.json` (with `export`), `host-config.share.json` (with `export` and `share`), `host-config.session.json` (with `session`), `host-config.comments.json` (with `comments` and its `crop`), `host-config.live.json` (with `state` and `switch`), `host-config.follow.json` (with `timeline`, `follow`, the two addresses, and `snapshot`), and `host-config.fixed.json` (the same with no `follow`).

## The frame

The host page frames `page` with `sandbox="allow-scripts"`, plus `allow-popups allow-popups-to-escape-sandbox` when `popups` is set. It never adds `allow-same-origin`: the page keeps the opaque origin and the CSP of its `/a/` reply. It adds `?theme=` from `prefers-color-scheme`, `?live=1` when `reload` is set and the page follows the newest state or has no `timeline`, `?comment=1` when `comments` is set, and the plain `#hash` of its own address (`/^[A-Za-z0-9_.-]{1,128}$/`). The content link of a plain page adds `live.js` to its entry for `?live=1` and for `?comment=1`, so that the picker of comment mode is there.

## The header

The bar shows the title, the version chip, the session chip, and Play for a canvas. At the right, the "Updated" pill comes before the group of controls. The group holds Comment, Live, Share and Export. With a `timeline`, the version picker takes the place of the chip, and the pill "N changes since v<n>" and "Go to latest" come after the picker.

- **The version picker.** It shows when `timeline` is set and the config gives an address for a row. A page that follows shows "Latest · in progress" while files changed since the newest version or there is no version, and "Latest · v<n>" when the newest state is the newest version. A fixed page shows "v<n> · latest" on the newest version and "v<n> · old" on another version. A solid ring marks a saved version. A dashed amber ring marks a state in progress, so the color is not the only signal. A click, Enter or Space opens the menu: the row "Latest" with the detail "in progress" or the version that the newest state equals, then one row for each version, "v<n> · <label>" with a line "<by> · <time>". The row of the open page has `aria-current="page"` and the focus. A click on a row goes to its address with the query and the hash of the page. The arrow keys and Home and End move between the rows. Escape closes the menu and returns the focus to the picker. Tab closes it. The menu is a lazy chunk: the page loads it when the config has a `timeline`, and a `timeline` event draws the rows of an open menu again.
- **Go to latest.** The button shows on a fixed page of a version that is not the newest, when `latest_url` is set. A click goes to `latest_url` with the query and the hash of the page.
- **The pill.** A fixed page on the newest version with `changed` files shows "1 change since v<n>" or "N changes since v<n>" and a Show button. The button shows only when `latest_url` is set. The text comes from `timeline` at load and from each `timeline` event. Show goes to `latest_url` with the query and the hash of the page.
- **The tab with a timeline.** The title is "In progress · <title>" while the newest state is in progress, and "<title>" else. The mark of the tab is the mark of `live` in progress, and the mark of `saved` else.
- **The chip.** A page with a `timeline` hides the chip. A saved version shows `v<n> · latest` when `n` equals `of`, `v<n> of <of>` when `of` is known, and `v<n>` when `of` is not known. A live draft and a waiting draft show a green dot and "Live draft". The word "Live" is in the chip, so the color is not the only signal.
- **Comment.** The control shows when `comments` is set. It is a toggle button: `aria-pressed` is `true` in comment mode, and its title is "Comment (C)". `C` changes comment mode, and Escape closes the composer, or ends the mode when no composer is open. A `C` in a text field does nothing. The frame sends `comment.key {key}` when a person presses the key there: a plain `c` in a page, a doc or a canvas, and Escape in comment mode. A frame that shows a board in Play sends `canvas.close` on an Escape: in comment mode the host ends the mode first, and Play stays. The start of comment mode is for a saved version. A page that follows the newest state in progress calls `snapshotNow()` and then goes to the page of that version; a page that follows a state that is not in progress goes to the page of the newest version; a page with no draft folder does the same when the snapshot route refuses. The address of that page gets `comment=1`, and the page starts in comment mode at its load. The flag then goes out of the address, so that a reload does not start the mode again. A fixed page and a page with no `timeline` start the mode at once. After the start, the host sends `comment.mode {on: true}` to the frame when the frame loads, and each new frame gets it again. A `timeline` event changes nothing in comment mode.
- **The tray.** In comment mode, the tray takes the right of the page. Its heading is "Review". Its tabs are Pending, Open and Resolved, each with the count of its threads: a pending comment is Pending, a resolved thread is Resolved, and open, sent and addressed threads are Open. The arrow keys, Home and End move between the tabs and select one. The Open tab shows one line for each batch with open comments above the cards: "Batch b7 · 3 comments", then the label of its delivery with a symbol (a clock while the batch waits, an arrow while a path has it, and a check when the agent got it). The symbol is for the eye only. A card shows the number of its thread (the number of its pin on the page), the place of its anchor ("Element · button “Get started”", "Text · “Welcome to Acme”", "Block · revenue"), and a tag with its state: a dashed tag is pending, a filled number is open, a check with the tag "Addressed in v<n>" is answered, and a check with the tag "resolved" is resolved. A reply shows its author ("agent · v<n>" for the answer that names a version) and its text. A pending card has Edit and Delete. An open thread has Reply and Resolve. On `comment.pick {anchor}` from the frame, the composer opens with the focus: Save or Ctrl+Enter (⌘+Enter) adds the comment and Cancel closes it. The composer of a reply or an edit shows in the card of its thread. A reply of an agent has a tinted box. In Play, the focus goes back to the board after Save, Cancel and Submit, so that the arrows move between the boards. When the pick has `live: true` (the page has a script of its own), the host first posts `comment.snapshot` to the frame and waits for `comment.snapshotted` at most 2 seconds: Save then sends the `snapshot` with the comment, with `viewport` set to the size of the frame. A pick that brings its `snapshot` (a canvas in Play) sends that one. A hint over the bottom of the stage reads "Click an element · click a picture for a pixel · drag for a region · Esc ends" while the mode is on. It does not show on a doc. Under the text of a card, the tray shows the crop of the comment: a thumbnail of at most 160 px when the crop is `ready` (its alt text is "Crop of comment N", and a click opens it at full size in a dialog; Escape and a click on the backdrop close the dialog, and comment mode stays), "Crop in the queue" when the crop is `queued`, and "No crop: <reason>" when the crop is `none`. A card without a crop shows none of these. Reply opens the composer for the thread, and Edit opens it with the text of the comment. When comments wait for a submit, the footer shows the note for the batch and "Submit N comments". The thread of a pin comes into view with a ring on `comment.focus`. A thread of another version has a tag with its version ("from v3"). Its anchor in this version has a mark and words: "▲ Changed since v3" with a Show button that opens the crop of v3 and "Open v3", "⊘ Not in v5" with the crop of the origin ("No crop of v3" when there is none), or "○ Checking" while a page must still find the anchor. A click on the place of a thread scrolls the page to its pin (`comment.focus` to the frame). A thread whose anchor is missing, or of a later version, opens the version of its origin: the host puts `thread=<id>` and `comment=1` in the address and goes to that version. A load with `?thread=<id>` starts comment mode on that thread and drops the query. The tag "Addressed in v5" gets "· Go to v5" when the page shows an older version; a click goes there. Each frame of the stream of the comments route reads the list again: the tray draws again, and the frame gets `comments.changed` and `comment.pins`. An error shows in the banner with the text of the server.
- **Live.** The control shows when `switch` is set and `timeline` is absent. It is a toggle button with a dot and the word "Live", so the color is not the only signal. `aria-pressed` is `true` on a live or a waiting draft. A click goes to `switch` in the same tab, with the query and the hash of the host page.
- **Export.** The control shows when `export.formats` has a format of the
  kind. The menu lists the formats of the kind that are in `formats`, each
  with a line that tells what the file is:
  - a canvas: PDF (all boards, one page each), PNG (all boards as a .zip, 2×),
    PNG of this board (only while a board is open), and HTML (portable copy,
    .zip);
  - a page: PDF (the whole page, paged), PNG (the whole page), and HTML
    (portable copy, one file);
  - a doc: PDF, Word (.docx), Markdown (.md), and HTML (one file).
  A click or Enter on a row runs it: the host page calls
  `GET <export.url>?format=<format>`, with `&board=<path>` for the board in
  Play, and saves the file with the name of `Content-Disposition`. The row is
  busy until the answer comes; the other rows stay usable. An error shows in
  the banner with the text of the server.
- **The keys of the menu.** Tab reaches Export. Enter or Space opens the
  menu. The arrow keys move between the rows. Escape closes the menu and
  returns the focus to Export. Tab closes it.
- **Share.** The control shows when `share` is set. A click opens the popover
  of the share: the heading "Tailnet link", the line of the tailnet, a toggle
  "Latest" / "Only v<n>", the link with a Copy button, a row for each scope
  that is off with its reason, and a footer with the count of shares, the date
  of the oldest one, and a Revoke button for each active share. The first
  click on Copy makes the link with `POST <share.url>` and shows "Share link"
  until the answer comes. Escape and a click outside close the popover; the
  focus goes back to Share. Tab stays inside while it is open.
- **The session chip.** The chip shows when `session` is set. It shows the link of the artifact to an agent session. A symbol and words show the state, so color is not the only signal: "● Linked · live", "◐ Linked · queued", "✕ Link broken", or "○ Not linked". With a session, the words name the agent and its title: "Linked · <agent> · “<title>” · live". A narrow bar cuts the name of the session. The state in words stays visible. The page reads the link at load. Then it reads the link each 20 seconds while the tab shows, and at each return to the tab. After a set, the chip shows the link of the answer. A read that fails keeps the chip as it is, and shows no banner. The chip changes neither the title nor the mark of the tab.
- **The session picker.** A click on the chip opens the picker. Its heading is "Linked session". It shows the reason of the link and one row for each running session. When the artifact is linked, it also shows an Unlink button. A row shows the agent, the title, the folder, and the time of the last turn: "last turn 3 min ago". The row of the linked session has a check and the word "Linked". When the list is empty, the picker shows "No running sessions". A click on a row, or Enter, links that session. Unlink clears the link. Up and Down move between the rows. Tab stays inside the picker. Escape and a click outside close it, and the focus goes back to the chip. An error shows in the banner with the text of the server.
- **The tab.** The icon of the tab is the mark of the state: a dark tile with
  a ring. A saved version has a blue ring and a light center dot. A live
  draft has a green ring and a green dot. A waiting draft has an amber dashed
  ring and no dot. The marks are in `contract/host-icons/<state>.svg`, and
  `HostIcon` gives each one as a data URL. The title of the tab starts with
  the state in words for a draft: "Live · <title>" and "Waiting · <title>". A
  saved version has no prefix. When `icon` is set, the tab shows that picture
  and the title keeps the prefix. A phone that adds the page to its home
  screen uses `/_t/elements@1/assets/apple-touch-icon.png`: the saved mark at
  180 px, with square corners, because iOS rounds them.
- **From waiting to live.** The first change of the files of a waiting draft
  sets its state to live: the mark and the title change. A host page never
  goes back to waiting.

## The routes

The host page calls only the routes of its config, and only with `fetch`:

- `POST <bridge>` with `{cap, hello}` or `{cap, request}`. A 200 answer is a
  `ready` or a `response` frame. A 202 answer maps to the error `held`. A
  409 `confirm_required` opens the dialog; "Allow once" posts
  `POST <bridge>/confirm` with `{cap, confirm_id, decision: "once"}` and
  "Deny" posts `decision: "deny"`. Any other error envelope becomes an
  `error` frame for the request id.
- `GET <export.url>?format=<format>[&board=<path>]` for the Export menu. The reply is the file, with `Content-Disposition: attachment; filename="..."`. An error is the error envelope of the host.
- `GET <share.url>` lists the shares of the artifact (`{shares: [{id, url, version, createdAt, revokedAt?}]}`); `POST <share.url>` with `{version}` makes one (0 is the latest); `POST <share.url>/<id>/revoke` ends one. The answer of a share has `version` 0 or no `version` for the latest. A host may keep the ended shares in its list with `revokedAt`: the popover shows the active shares only. An error is the error envelope of the host, and shows in the banner with the text of the server.
- `GET <session.url>` gives the link of the artifact to an agent session: `{state, session?, reason?}`. `state` is `live`, `queued`, `broken`, or `none`. `session` is the agent session of the link: `{id, agent, title?, folder?, lastTurn?}`. It is absent when there is no link. `agent` is the name of the coding agent. `lastTurn` is a time in RFC 3339. `reason` is a line for people that tells why the state is not live. The fixtures are `host-session.link.json` and `host-session.list.json`.
- `GET <session.url>/sessions` gives the running sessions that the host can link: `{sessions: [{id, agent, title?, folder?, lastTurn?}]}`.
- `POST <session.url>` with `{session}`. The id of a session sets the link to that session. An empty `session` clears the link. The answer is the new link, in the shape of the answer of the GET. An error is the error envelope of the host, and shows in the banner with the text of the server. For example, a 409 says that the session ended. The fixture is `host-session.set.json`.
- `GET <comments.url>?all_versions=1[&in=<n>]` lists the threads of each version of the artifact, newest first, and its batches with open comments: `{comments: [Comment], batches?: [Batch]}` (`response.comments.list`, `response.comments.list.batches`, `response.comments.list.all`). `in` is the version of the page; each top-level comment then has its `match` for that version. A state in progress sends no `in`. `POST <comments.url>/anchored` with `{version, reports: [AnchorReport]}` gets the anchors of the pins as the page measured them (`event.comment.anchored`). The answer is `{changed: <count>}`, and the page reads the list again. A state in progress posts nothing. `POST <comments.url>` with `{version, anchor, text, parent_id?}` adds a comment, or a reply with `parent_id`, and gives the `Comment`. `POST <comments.url>/<id>/edit` with `{text}` changes a pending comment. `POST <comments.url>/<id>/delete` deletes a pending comment. `POST <comments.url>/<id>/resolve` resolves a thread and gives the `Comment`. `POST <comments.url>/submit` with `{version, note}` sends all pending comments of the artifact as one batch with that version. The answer is the batch: `{id, artifact_id, version, note, comments, author, created_at, delivery?}`. `comments` is the list of the ids of its comments. `delivery` is `{state, label, at?}` and says how the batch goes to the agent ("Docs" in `CONTRACT.md`). `GET <comments.url>/stream` is an `EventSource`: each `event: comments` has `data: {artifact_id, comment, state, revision}`, and the page reads the list again. `GET <comments.crop>` with the id of a comment in place of `{comment}` gives the crop of that comment as a PNG. An error is the error envelope of the host, and shows in the banner with the text of the server.
- `GET <reload>` as an `EventSource`. It writes `: connected`, then `event: tree` with `data: {"<path>":"<mark>"}`, where the mark changes with the file, then `event: timeline` with `data: <Timeline>` when the stream has a timeline, then `event: files` and `data: {"paths":[...]}` for each change, and `event: timeline` after each save. When `trebi.json` is in the paths, the host page loads again in full: the kind of the page can change. When the page is a canvas, or a plain page that sent `page.live`, the host posts `files.changed` with the paths. Else it mounts a new frame and posts `scroll.restore` after the frame loads. A plain message with no event name loads the frame again. A fixed page (`timeline` with no `follow`) uses only the `timeline` events: `files`, `tree` and a plain message change nothing in its frame. A browser permits six connections to one host for all its tabs, so a hidden page closes its streams. It connects again when it shows, and the tree tells what it missed. A page that got no `tree` keeps the change stream open.
- `POST <snapshot>` with `{}`. The answer is `{"version": <n>, "unchanged": <bool>}`: `unchanged` is `true` when the files had no change, and `version` is then the newest version. An error is the error envelope of the host `{error: {code, message}}`, and `snapshotNow` rejects with its message.

The host shows an "Updated" pill on `page.patched {changes}`: "Updated · <label 1>, <label 2>", and `+N` for more. The pill stays 8 seconds, longer while it has the pointer or the focus. Its Show button posts `live.jump` with the `target` of a change, and each click goes to the next change. The close button and Escape hide it. On `page.remount {anchor}` the host makes a new frame that replaces the old one only when the new one loads, and it sends `scroll.restore` with the anchor.

`downloads.save` never reaches the bridge: the host saves the file itself,
with a 64 MiB cap, a safe file name, and three saves a minute before it asks
the person.

`window.trebiHost` holds two functions of the module for comment mode, which freezes the view on a saved version. `snapshotNow()` posts to `snapshot` and gives the number of the version as a promise. It rejects when `snapshot` is absent, or with the message of the host. `freezeAt(n)` goes to the page of version `n` through `version_url`, and keeps the query and the hash of the page. It does nothing when `version_url` is absent.

## The policy

The CSP of the host page is:

```
default-src 'none'; script-src <origin>/_t/; style-src <origin>/_t/ 'unsafe-inline'; connect-src <origin><bridge> <origin><bridge>/confirm [<origin><reload>] [<origin><export>] [<origin><share> <origin><share>/] [<origin><session> <origin><session>/] [<origin><comments> <origin><comments>/] [<origin><snapshot>]; frame-src <origin>/a/<cap>/; img-src data: <origin>/_t/ [<origin><crop folder>]; base-uri 'none'; form-action 'none'
```

- `connect-src` lists exactly the bridge route, its `/confirm` route, the
  reload route, the export route, the share route, the folder of the
  share route with a slash, for its revoke calls, the session route, the
  folder of the session route with a slash, for its list of sessions, the
  comments route, the folder of the comments route with a slash, for its
  children, and the snapshot route.
  `version_url` and `latest_url` are addresses that the browser goes to, not
  routes that the page calls: they are not in the list. It has no `'self'`,
  `*`, or bare origin. A call to any other path, such as `/v1/...`, fails in
  the browser.
- `img-src` lists `data:` (the icon of the tab), `<origin>/_t/` (the
  apple-touch icon of the runtime folder), and the folder of the crops: the
  route of the crops of `comments` up to `{comment}`, for example
  `<origin>/artifacts/<token>/comments/`. The thumbnails of the tray load
  from there.
- The scripts come only from `<origin>/_t/`. The host page runs no script
  from the bundle.
- The page accepts a message only from the window of its own frame, and only
  a valid `trebi-artifact/1` frame. It never forwards a URL or a path from
  the page to `fetch`.
- The strings of the bundle and of the bridge (the title, the confirm text,
  the file names) show only as text nodes, never as HTML.
- The reply also sets `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, and `X-Frame-Options: DENY`.

## The module routes

- `GET /h/<cap>/` serves the host page with `Bridge` `/bridge`.
- `Host.ServeHost` serves one token with the `Bridge`, `Reload`, `State`,
  `Of`, `Export`, `Share`, `Session`, `Comments`, `Switch`, `Timeline`,
  `Follow`, `VersionURL`, `LatestURL`, and `Snapshot` of its options. A nil
  `Timeline` puts no new field in the config. `Snapshot` goes into
  `connect-src`. It fills the `icon` of the config from the manifest of the
  version. It calls `HostOptions.Allow` after it verifies the cap;
  `ErrCapRevoked` answers 410 with the code `revoked`.
- `HostSession` is the `Session` of the options. Its `URL` may hold `{id}`. The config gets the route with the id of the artifact, and `connect-src` gets the route and the route with a slash. A nil `Session` puts no `session` field in the config and no source in `connect-src`. `HostSessionLink` is the answer of the GET and of the POST. `HostSessionList` is the answer of the list. `HostSessionSet` is the body of the POST. `HostSessionState` has the values `HostSessionLive`, `HostSessionQueued`, `HostSessionBroken`, and `HostSessionNone`.
- `HostComments` is the `Comments` of the options. Its `URL` may hold `{id}`. The config gets the route with the id of the artifact and its `Version`, and `connect-src` gets the route and the route with a slash. `Crop` is the route of the crop of a comment, with `{comment}` in its place: the config gets it as `crop`, and `img-src` gets its folder, the route up to `{comment}`. A nil `Comments`, or an empty `URL`, puts no `comments` field in the config and no source in `connect-src` nor in `img-src`. `CommentNewArgs` is the body of the POST that adds a comment, with its optional `Snapshot`. `CommentEditArgs` is the body of an edit. `CommentSubmitArgs` is the body of a submit, and `Batch` is its answer. `CommentChange` is the data of one `comments` frame of the stream.
- `HostTimeline` is the `Timeline` of the config. `Newest()` gives the number
  of the newest version, or 0. `Progress()` is true when `Changed` is over 0
  or when there is no version.
- `live.Hub` is the SSE route of `reload`. `NewHub(dir)` makes the hub of a folder: each stream gets `event: tree` with its files after `: connected`. `Send` gives `event: files` to
  each open stream. `SendTimeline` gives `event: timeline` to each open
  stream and keeps the timeline: a stream that connects later gets it after
  the tree.
- `HostIcon(state)` gives the data URL of the mark of a state.
- `Host.ServeLatest` mints a short cap for the newest version of an id and
  redirects (303) to `/h/<cap>/`. The module does not mount it: the caller
  mounts it at `GET /h/id/<id>` behind its own auth.
- `Link` gives `host_url`, the `/h/<cap>/` of its cap.
