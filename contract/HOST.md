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
| `reload` | string? | The URL of an SSE route. `event: files` with `{paths}` goes to a canvas as `files.changed`, and to a plain page that sent `page.live`; when `trebi.json` is in the paths, the host page loads again in full. For other kinds, the host loads the frame again with `live=1` and sends `scroll.restore` with the last `page.scroll`. A plain message with no event name loads the frame again. |
| `state` | `HostState`? | `live` or `waiting`. Absent means a saved version. It sets the mark of the tab, the prefix of the title, and the version chip. |
| `n` | int? | The number of the version. |
| `of` | int? | The number of saved versions of the artifact. Absent or `0` means not known. |
| `icon` | string? | A data URL of the picture of the tab, made from the `icon` file of the manifest (PNG, SVG, ICO, or WebP, at most 64 KiB). When it is absent, the tab shows the mark of the state. |
| `export` | `Export`? | The export route of the host: `url` (the route, with the id of the artifact in place of `{id}`) and `formats` (the formats that the route answers, in the order of the menu). Absent hides the Export control. |
| `share` | `Share`? | The share route of the host: `url` (the route, with the id of the artifact in place of `{id}`), `version` (the number of the open page, for "Only v<n>"), and `scopes` (each `{scope, label, detail?, available, reason?}`; a scope that is off shows its reason and has no button). Absent hides the Share control. |
| `switch` | string? | The address of the other view of the artifact: the live draft when `state` is absent, the newest saved version when `state` is `live` or `waiting`. Absent hides the Live control. |

The fixtures are `host-config.json` (with `bridge`),
`host-config.static.json` (with `ready`), `host-config.export.json` (with
`export`), `host-config.share.json` (with `export` and `share`), and
`host-config.live.json` (with `state` and `switch`).

## The frame

The host page frames `page` with `sandbox="allow-scripts"`, plus
`allow-popups allow-popups-to-escape-sandbox` when `popups` is set. It never
adds `allow-same-origin`: the page keeps the opaque origin and the CSP of
its `/a/` reply. It adds `?theme=` from `prefers-color-scheme`, `?live=1` when
`reload` is set, and the plain `#hash` of its own address
(`/^[A-Za-z0-9_.-]{1,128}$/`).

## The header

The bar shows the title, the version chip, and Play for a canvas. At the
right, the "Updated" pill comes before the group of controls. The group
holds Live, Share and Export.

- **The chip.** A saved version shows `v<n> · latest` when `n` equals `of`,
  `v<n> of <of>` when `of` is known, and `v<n>` when `of` is not known. A
  live draft and a waiting draft show a green dot and "Live draft". The word
  "Live" is in the chip, so the color is not the only signal.
- **Live.** The control shows when `switch` is set. It is a toggle button
  with a dot and the word "Live", so the color is not the only signal.
  `aria-pressed` is `true` on a live or a waiting draft. A click goes to
  `switch` in the same tab, with the query and the hash of the host page.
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
- `GET <reload>` as an `EventSource`. It writes `: connected`, then `event: files` and `data: {"paths":[...]}` for each change. When `trebi.json` is in the paths, the host page loads again in full: the kind of the page can change. When the page is a canvas, or a plain page that sent `page.live`, the host posts `files.changed` with the paths. Else it mounts a new frame and posts `scroll.restore` after the frame loads. A plain message with no event name loads the frame again.

The host shows an "Updated" pill on `page.patched {changes}`: "Updated · <label 1>, <label 2>", and `+N` for more. The pill stays 8 seconds, longer while it has the pointer or the focus. Its Show button posts `live.jump` with the `target` of a change, and each click goes to the next change. The close button and Escape hide it. On `page.remount {anchor}` the host makes a new frame that replaces the old one only when the new one loads, and it sends `scroll.restore` with the anchor.

`downloads.save` never reaches the bridge: the host saves the file itself,
with a 64 MiB cap, a safe file name, and three saves a minute before it asks
the person.

## The policy

The CSP of the host page is:

```
default-src 'none'; script-src <origin>/_t/; style-src <origin>/_t/ 'unsafe-inline'; connect-src <origin><bridge> <origin><bridge>/confirm [<origin><reload>] [<origin><export>] [<origin><share> <origin><share>/]; frame-src <origin>/a/<cap>/; img-src data: <origin>/_t/; base-uri 'none'; form-action 'none'
```

- `connect-src` lists exactly the bridge route, its `/confirm` route, the
  reload route, the export route, the share route, and the folder of the
  share route with a slash, for its revoke calls. It has no `'self'`, `*`, or
  bare origin. A call to any other path, such as `/v1/...`, fails in the
  browser.
- `img-src` lists `data:` (the icon of the tab) and `<origin>/_t/` (the
  apple-touch icon of the runtime folder).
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
  `Of`, `Export`, and `Share` of its options. It fills the `icon` of the
  config from the manifest of the version. It calls `HostOptions.Allow` after
  it verifies the cap; `ErrCapRevoked` answers 410 with the code `revoked`.
- `HostIcon(state)` gives the data URL of the mark of a state.
- `Host.ServeLatest` mints a short cap for the newest version of an id and
  redirects (303) to `/h/<cap>/`. The module does not mount it: the caller
  mounts it at `GET /h/id/<id>` behind its own auth.
- `Link` gives `host_url`, the `/h/<cap>/` of its cap.
