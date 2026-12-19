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

The fixtures are `host-config.json` (with `bridge`) and
`host-config.static.json` (with `ready`).

## The frame

The host page frames `page` with `sandbox="allow-scripts"`, plus
`allow-popups allow-popups-to-escape-sandbox` when `popups` is set. It never
adds `allow-same-origin`: the page keeps the opaque origin and the CSP of
its `/a/` reply. It adds `?theme=` from `prefers-color-scheme`, `?live=1` when
`reload` is set, and the plain `#hash` of its own address
(`/^[A-Za-z0-9_.-]{1,128}$/`).

## The routes

The host page calls only the routes of its config, and only with `fetch`:

- `POST <bridge>` with `{cap, hello}` or `{cap, request}`. A 200 answer is a
  `ready` or a `response` frame. A 202 answer maps to the error `held`. A
  409 `confirm_required` opens the dialog; "Allow once" posts
  `POST <bridge>/confirm` with `{cap, confirm_id, decision: "once"}` and
  "Deny" posts `decision: "deny"`. Any other error envelope becomes an
  `error` frame for the request id.
- `GET <reload>` as an `EventSource`. It writes `: connected`, then `event: files` and `data: {"paths":[...]}` for each change. When `trebi.json` is in the paths, the host page loads again in full: the kind of the page can change. When the page is a canvas, or a plain page that sent `page.live`, the host posts `files.changed` with the paths. Else it mounts a new frame and posts `scroll.restore` after the frame loads. A plain message with no event name loads the frame again.

The host shows an "Updated" pill on `page.patched {changes}`: "Updated · <label 1>, <label 2>", and `+N` for more. The pill stays 8 seconds, longer while it has the pointer or the focus. Its Show button posts `live.jump` with the `target` of a change, and each click goes to the next change. The close button and Escape hide it. On `page.remount {anchor}` the host makes a new frame that replaces the old one only when the new one loads, and it sends `scroll.restore` with the anchor.

`downloads.save` never reaches the bridge: the host saves the file itself,
with a 64 MiB cap, a safe file name, and three saves a minute before it asks
the person.

## The policy

The CSP of the host page is:

```
default-src 'none'; script-src <origin>/_t/; style-src <origin>/_t/ 'unsafe-inline'; connect-src <origin><bridge> <origin><bridge>/confirm [<origin><reload>]; frame-src <origin>/a/<cap>/; img-src data:; base-uri 'none'; form-action 'none'
```

- `connect-src` lists exactly the bridge route, its `/confirm` route, and
  the reload route. It has no `'self'`, `*`, or bare origin. A call to any
  other path, such as `/v1/...`, fails in the browser.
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
- `Host.ServeHost` serves one token with the `Bridge` and `Reload` of its
  options.
- `Host.ServeLatest` mints a short cap for the newest version of an id and
  redirects (303) to `/h/<cap>/`. The module does not mount it: the caller
  mounts it at `GET /h/id/<id>` behind its own auth.
- `Link` gives `host_url`, the `/h/<cap>/` of its cap.
