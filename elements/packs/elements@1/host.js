import { P as K } from "./chunks/protocol-CjGOsxoK.js";
const Ne = {
  pdf: "pdf",
  png: "png",
  html: "html",
  md: "md",
  docx: "docx"
}, Me = {
  canvas: [
    { format: "pdf", label: "PDF", detail: "All boards, one page each" },
    { format: "png", label: "PNG", detail: "All boards as a .zip, 2×" },
    { format: "png", label: "PNG of this board", detail: "2×", board: !0 },
    { format: "html", label: "HTML", detail: "Portable copy, .zip" }
  ],
  page: [
    { format: "pdf", label: "PDF", detail: "Whole page, paged" },
    { format: "png", label: "PNG", detail: "Whole page" },
    { format: "html", label: "HTML", detail: "Portable copy, one file" }
  ],
  doc: [
    { format: "pdf", label: "PDF", detail: "Paged file" },
    { format: "docx", label: "Word", detail: ".docx" },
    { format: "md", label: "Markdown", detail: ".md, the source" },
    { format: "html", label: "HTML", detail: "One file" }
  ]
};
function qe(e) {
  return e === "canvas" || e === "doc" ? e : "page";
}
function Fe(e, t, n) {
  return Me[qe(e)].filter(
    (r) => t.includes(r.format) && (r.board !== !0 || n !== void 0)
  );
}
function We(e) {
  if (!e) return "";
  const t = /filename\*\s*=\s*utf-8''([^;]+)/i.exec(e);
  if (t?.[1])
    try {
      return decodeURIComponent(t[1]);
    } catch {
    }
  const n = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(e);
  return (n?.[1] ?? n?.[2] ?? "").trim();
}
function ge(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
async function He(e, t, n) {
  const r = new URL(e.url, location.href);
  r.searchParams.set("format", t.format), t.board === !0 && n !== void 0 && r.searchParams.set("board", n);
  const o = await fetch(r);
  if (!o.ok) {
    const v = (await o.json().catch(() => null))?.error?.message;
    throw new Error(
      typeof v == "string" && v !== "" ? v : `the export answered ${o.status}`
    );
  }
  const i = await o.blob(), d = ge(
    We(o.headers.get("content-disposition")) || `export.${Ne[t.format] ?? "bin"}`
  ), u = URL.createObjectURL(i), p = document.createElement("a");
  p.href = u, p.download = d, document.body.appendChild(p), p.click(), p.remove(), setTimeout(() => URL.revokeObjectURL(u), 1e3);
}
const ze = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#1FB386" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#1FB386"/></svg>', ye = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#5AAEE8" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#E9EAEE"/></svg>', Je = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#E9A21A" stroke-width="3.2" stroke-dasharray="5 4"/></svg>', Ke = { saved: ye, live: ze, waiting: Je };
function Ve(e) {
  return /^data:([^;,]+)/.exec(e)?.[1] ?? "";
}
function Ge(e) {
  const t = Ke[e] ?? ye;
  return `data:image/svg+xml,${encodeURIComponent(t.trim())}`;
}
function Xe(e) {
  return e.icon?.startsWith("data:image/") ? { href: e.icon, type: Ve(e.icon) } : { href: Ge(e.state), type: "image/svg+xml" };
}
function Qe(e, t) {
  switch (e) {
    case "live":
      return `Live · ${t}`;
    case "waiting":
      return `Waiting · ${t}`;
    default:
      return t;
  }
}
function Ze(e, t, n) {
  return e !== "saved" ? "Live draft" : t <= 0 ? "" : n <= 0 ? `v${t}` : t >= n ? `v${t} · latest` : `v${t} of ${n}`;
}
function Ye(e, t) {
  return e ? `In progress · ${t}` : t;
}
function re(e, t) {
  e.title = t.timeline ? Ye(t.state === "live", t.title) : Qe(t.state, t.title);
  const n = e.getElementById("chip");
  if (n) {
    const o = t.timeline ? "" : Ze(t.state, t.n, t.of);
    n.textContent = o, n.hidden = o === "", n.classList.toggle("live", !t.timeline && t.state !== "saved");
  }
  const r = e.getElementById("icon");
  if (r) {
    const { href: o, type: i } = Xe(t);
    r.setAttribute("href", o), r.setAttribute("type", i);
  }
}
const fe = 64 * 1024 * 1024, Y = 1e4;
function s(e) {
  return typeof e == "object" && e !== null;
}
const ve = document.getElementById("trebi-host");
if (!ve) throw new Error("host.html has no #trebi-host config");
const a = JSON.parse(ve.textContent ?? "{}"), we = document.getElementById("shell"), be = document.getElementById("progress"), Z = document.getElementById("banner"), C = document.getElementById("confirm"), et = document.getElementById("confirm-text"), tt = document.getElementById("confirm-once"), U = document.getElementById("play"), k = document.getElementById("updated"), nt = document.getElementById("updated-text"), rt = document.getElementById("updated-show"), ot = document.getElementById("updated-close");
let g = document.getElementById("page");
const _ = a.type === "canvas";
_ && (U.hidden = !1);
let z = a.state === "live" || a.state === "waiting" ? a.state : "saved";
function oe() {
  return {
    state: z,
    title: a.title,
    n: a.n ?? 0,
    of: a.of ?? 0,
    icon: a.icon,
    timeline: !!a.timeline
  };
}
if (a.title) {
  const e = document.getElementById("title");
  e && (e.textContent = a.title);
}
re(document, oe());
const Ee = ["allow-scripts"];
a.popups && Ee.push("allow-popups", "allow-popups-to-escape-sandbox");
g.setAttribute("sandbox", Ee.join(" "));
U.disabled = !0;
function l(e) {
  g.contentWindow?.postMessage(e, "*");
}
function y(e, t) {
  return { v: K, type: "event", name: e, data: t };
}
function f(e, t, n, r) {
  return {
    v: K,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let M = null;
function j(e) {
  Z.textContent = e, Z.hidden = !1, M !== null && clearTimeout(M), M = setTimeout(() => {
    Z.hidden = !0, M = null;
  }, Y);
}
function at(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
const ee = !!a.timeline && !a.follow;
function xe() {
  const e = new URL(a.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), a.reload && !ee && e.searchParams.set("live", "1");
  const n = at(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let V = null, G = !1, T = !1;
function it(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function ke() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  l(y("theme", { mode: e ? "dark" : "light" }));
}
let x = "wait", w = null;
function st(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: Y } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: Y };
  }
  return { state: e, after: 0 };
}
function D(e) {
  if (x === "done") return;
  const t = st(x, e);
  x = t.state, (t.after > 0 || x === "done") && (w !== null && clearTimeout(w), w = null), t.after > 0 && (w = setTimeout(() => {
    w = null, D("timeout");
  }, t.after)), x === "done" && (be.hidden = !0, we.setAttribute("aria-busy", "false"), T && !G && (T = !1, O()));
}
function Le(e) {
  const t = V ?? { x: 0, y: 0 };
  return e ? y("scroll.restore", { x: t.x, y: t.y, anchor: e }) : y("scroll.restore", { x: t.x, y: t.y });
}
function Se() {
  W = null, X = !1, U.disabled = !0, G = !1, T = !1, x = "wait", w !== null && clearTimeout(w), w = null, we.setAttribute("aria-busy", "true");
}
let S = null;
function O(e) {
  S?.remove(), S = null;
  const t = g.cloneNode(!1);
  t.addEventListener("load", () => {
    D("load"), (V || e) && l(Le(e));
  }), t.src = xe(), g.replaceWith(t), g = t, Se(), be.hidden = !1;
}
function ct(e) {
  S?.remove();
  const t = g.cloneNode(!1);
  t.addEventListener("load", () => {
    D("load"), (V || e) && l(Le(e)), S?.remove(), S = null;
  });
  const n = g;
  n.removeAttribute("id"), n.className = "stale", S = n, t.src = xe(), n.after(t), g = t, Se();
}
let W = null, X = !1;
function lt(e) {
  return a.bridge ? (W ??= fetch(a.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: a.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !s(n) || n.type !== "ready")
      throw new Error(Ae(t.status, n));
    return n;
  }).catch((t) => {
    throw W = null, t;
  }), W) : Promise.reject(new Error("the page has no bridge"));
}
async function dt(e) {
  D("hello");
  try {
    let t;
    if (a.ready) t = a.ready;
    else if (a.bridge) t = await lt(e);
    else return;
    l(t), ke(), _ && (X = !0, U.disabled = !1, Ie());
  } catch (t) {
    j(t instanceof Error ? t.message : String(t));
  }
}
const R = /* @__PURE__ */ new Set();
function Ae(e, t) {
  const n = s(t) && s(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function Be(e, t, n) {
  const r = s(n) && s(n.error) ? n.error : {}, o = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", i = s(r.details) ? r.details : void 0;
  return f(e, o, Ae(t, n), i);
}
async function Te(e, t) {
  return et.textContent = e, tt.textContent = t, C.returnValue = "", C.showModal(), new Promise((n) => {
    C.addEventListener(
      "close",
      () => {
        n(C.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function ut(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = s(e.display) ? e.display : {}, o = typeof r.subject == "string" ? r.subject : "", i = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", d = [t, n, o].filter((u) => u !== "");
  return d.length > 0 ? d.join(`
`) : `The page wants to run ${i}.`;
}
async function ft(e, t) {
  const n = typeof t.confirm_id == "string" ? t.confirm_id : "";
  if (n === "") return f(e, "invalid", "The confirm has no id.");
  let r;
  try {
    r = await fetch(`${a.bridge}/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: a.cap, confirm_id: n, decision: "once" })
    });
  } catch {
    return f(e, "unavailable", "The call did not reach the host.");
  }
  const o = await r.json().catch(() => null);
  return r.ok && s(o) && o.type === "response" ? o : r.ok && s(o) && o.decision === "deny" ? f(e, "denied", "The person did not allow this change.") : Be(e, r.status, o);
}
async function ht(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const o = await yt(e);
    R.has(t) || l(o);
    return;
  }
  if (!a.bridge) {
    l(f(t, "not_allowed", "This page has no bridge."));
    return;
  }
  let n;
  try {
    n = await fetch(a.bridge, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: a.cap, request: e })
    });
  } catch {
    R.has(t) || l(f(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!R.has(t)) {
    if (n.status === 202) {
      const o = s(r) && s(r.error) ? r.error : {};
      l(
        f(
          t,
          "held",
          typeof o.message == "string" && o.message !== "" ? o.message : "The call is held.",
          s(r) ? r : void 0
        )
      );
      return;
    }
    if (n.status === 409 && s(r) && s(r.error) && r.error.code === "confirm_required") {
      const o = s(r.error.details) ? r.error.details : {};
      if (!await Te(ut(o), "Allow once")) {
        l(f(t, "denied", "The person did not allow this change."));
        return;
      }
      const d = await ft(t, o);
      R.has(t) || l(d);
      return;
    }
    if (n.ok && s(r) && r.type === "response") {
      l(r);
      return;
    }
    l(Be(t, n.status, r));
  }
}
function mt(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function pt(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
const I = [];
function gt(e) {
  for (; I.length > 0 && e - (I[0] ?? e) >= 6e4; ) I.shift();
  const t = I.length < 3;
  return I.push(e), t;
}
async function yt(e) {
  const t = e.id;
  if (e.method !== "save") return f(t, "invalid", `downloads has no method ${e.method}`);
  const n = s(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", o = typeof n.mime == "string" ? n.mime : "application/octet-stream", i = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (i === null)
    return f(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (mt(i) > fe)
    return f(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: fe
    });
  if (!(gt(Date.now()) || await Te("This page saves many files. Allow it to save another?", "Allow"))) return f(t, "denied", "The person did not allow the download.");
  let u;
  try {
    u = pt(i);
  } catch {
    return f(t, "invalid", "content_base64 is not valid");
  }
  const p = ge(r), L = URL.createObjectURL(new Blob([u.buffer], { type: o })), v = document.createElement("a");
  return v.href = L, v.download = p, document.body.appendChild(v), v.click(), v.remove(), setTimeout(() => URL.revokeObjectURL(L), 1e3), { v: K, type: "response", id: t, result: { name: p, bytes: u.length } };
}
function Pe(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function J() {
  return new URL(location.href).searchParams.get("board");
}
let b;
function he(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function Ie() {
  if (!X) return;
  const e = J();
  Pe(e) ? (b = e, l(y("canvas.play", { board: e }))) : (b = void 0, l(y("canvas.stop")));
}
function vt(e) {
  switch (e.name) {
    case "page.ready":
      D("ready");
      return;
    case "page.error": {
      const t = s(e.data) ? e.data : {};
      typeof t.message == "string" && j(t.message);
      return;
    }
    case "canvas.open": {
      const t = s(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = J();
      b = Pe(t) ? t : void 0, _ && b !== void 0 && n !== t && he(t, n !== null);
      return;
    }
    case "canvas.close":
      b = void 0, _ && J() !== null && he(null, !1);
      return;
    case "canvas.link": {
      const t = s(e.data) ? e.data : {};
      typeof t.href == "string" && /^https?:/i.test(t.href) && window.open(t.href, "_blank", "noopener");
      return;
    }
    case "page.scroll": {
      const t = s(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && (V = {
        x: t.x,
        y: t.y,
        ...s(t.anchor) ? { anchor: t.anchor } : {}
      });
      return;
    }
    case "page.live": {
      if (!s(e.data) || e.data.patch !== !0) return;
      G = !0, T && (T = !1, O());
      return;
    }
    case "page.patched": {
      const t = s(e.data) ? e.data : {}, n = Array.isArray(t.changes) ? t.changes : [];
      wt(n, typeof t.board == "string" ? t.board : void 0);
      return;
    }
    case "page.remount": {
      const t = s(e.data) ? e.data : {};
      ct(s(t.anchor) ? t.anchor : void 0);
      return;
    }
  }
}
let B = null, H = [], te, Ce = 0;
function wt(e, t) {
  const n = t === void 0 ? e : e.filter((i) => i.kind === "board"), r = [...new Set(n.map((i) => i.label).filter((i) => i !== ""))];
  if (r.length === 0) return;
  const o = r.slice(0, 2).join(", ");
  nt.textContent = r.length > 2 ? `Updated · ${o} +${r.length - 2}` : `Updated · ${o}`, H = e.map((i) => i.target).filter((i) => i !== ""), te = t, Ce = 0, k.hidden = !1, ae();
}
function ae() {
  B !== null && clearTimeout(B), B = setTimeout(se, 8e3);
}
function ie() {
  B !== null && (clearTimeout(B), B = null);
}
function se() {
  ie(), k.hidden = !0;
}
k.addEventListener("pointerenter", ie);
k.addEventListener("pointerleave", ae);
k.addEventListener("focusin", ie);
k.addEventListener("focusout", ae);
rt.addEventListener("click", () => {
  te !== void 0 ? l(y("live.jump", { board: te })) : H.length > 0 && l(y("live.jump", { target: H[Ce++ % H.length] }));
});
ot.addEventListener("click", se);
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !k.hidden && se();
});
U.addEventListener("click", () => {
  X && l(y("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || C.open || J() === null || (b = void 0, l(y("canvas.stop")));
});
window.addEventListener("popstate", Ie);
const E = document.getElementById("export"), m = document.getElementById("export-menu");
a.export && a.export.formats.length > 0 && (E.hidden = !1);
function Q() {
  m.hidden || (m.hidden = !0, m.replaceChildren(), E.setAttribute("aria-expanded", "false"));
}
async function bt(e, t, n, r) {
  if (n.getAttribute("aria-busy") !== "true") {
    n.setAttribute("aria-busy", "true"), r.hidden = !1;
    try {
      await He(e, t, b), Q(), E.focus();
    } catch (o) {
      j(o instanceof Error ? o.message : String(o));
    } finally {
      n.removeAttribute("aria-busy"), r.hidden = !0;
    }
  }
}
function Re() {
  const e = a.export;
  if (!e) return;
  const t = Fe(a.type, e.formats, b);
  t.length !== 0 && (m.replaceChildren(
    ...t.map((n) => {
      const r = document.createElement("button");
      r.type = "button", r.className = "row", r.setAttribute("role", "menuitem");
      const o = document.createElement("span");
      o.className = "text";
      const i = document.createElement("span");
      i.className = "label", i.textContent = n.label;
      const d = document.createElement("small");
      d.textContent = n.detail, o.append(i, d);
      const u = document.createElement("span");
      return u.className = "busy", u.hidden = !0, u.setAttribute("aria-hidden", "true"), r.append(o, u), r.addEventListener("click", () => {
        bt(e, n, r, u);
      }), r;
    })
  ), m.hidden = !1, E.setAttribute("aria-expanded", "true"), m.querySelector(".row")?.focus());
}
E.addEventListener("click", () => {
  m.hidden ? Re() : Q();
});
E.addEventListener("keydown", (e) => {
  e.key === "ArrowDown" && (e.preventDefault(), m.hidden && Re());
});
m.addEventListener("keydown", (e) => _e(e, m, E, Q));
function _e(e, t, n, r) {
  const o = [...t.querySelectorAll(".row")], i = o.indexOf(document.activeElement);
  switch (e.key) {
    case "ArrowDown":
      e.preventDefault(), o[(i + 1) % o.length]?.focus();
      return;
    case "ArrowUp":
      e.preventDefault(), o[(i - 1 + o.length) % o.length]?.focus();
      return;
    case "Home":
      e.preventDefault(), o[0]?.focus();
      return;
    case "End":
      e.preventDefault(), o[o.length - 1]?.focus();
      return;
    case "Escape":
      e.preventDefault(), r(), n.focus();
      return;
    case "Tab":
      r();
      return;
  }
}
const h = {
  btn: document.getElementById("versions"),
  text: document.getElementById("versions-text"),
  menu: document.getElementById("versions-menu"),
  go: document.getElementById("to-latest"),
  since: document.getElementById("since"),
  sinceText: document.getElementById("since-text"),
  sinceShow: document.getElementById("since-show")
}, Oe = {
  follow: !!a.follow,
  n: a.n ?? 0,
  latestURL: a.latest_url ?? "",
  versionURL: a.version_url ?? ""
};
let ne, $e = null, q = null;
function N() {
  return q || (q = import("./chunks/versions-ybq1U1QN.js"), q.then((e) => {
    $e = e;
  })), q;
}
async function Ue(e) {
  const t = await N(), n = t.readTimeline(e);
  n && (ne = n, z = t.inProgress(n) ? "live" : "saved", re(document, oe()), t.renderHeader(h, Oe, n));
}
a.timeline && Ue(a.timeline);
function ce() {
  $e?.closeMenu(h);
}
h.btn.addEventListener("click", () => {
  h.menu.hidden ? N().then((e) => {
    ne && e.openMenu(h, Oe, ne);
  }) : ce();
});
h.menu.addEventListener(
  "keydown",
  (e) => _e(e, h.menu, h.btn, ce)
);
function je(e) {
  N().then((t) => location.assign(t.withQuery(e, location)));
}
h.go.addEventListener("click", () => {
  a.latest_url && je(a.latest_url);
});
h.sinceShow.addEventListener("click", () => {
  a.latest_url && je(a.latest_url);
});
function Et(e) {
  a.version_url && N().then(
    (t) => location.assign(t.versionHref(a.version_url ?? "", e, location))
  );
}
async function xt() {
  if (!a.snapshot) throw new Error("The page has no snapshot route.");
  return (await (await N()).postSnapshot(a.snapshot)).version;
}
window.trebiHost = { freezeAt: Et, snapshotNow: xt };
document.addEventListener("pointerdown", (e) => {
  !m.hidden && e.target !== E && !m.contains(e.target) && Q(), !h.menu.hidden && e.target !== h.btn && !h.menu.contains(e.target) && ce();
});
const F = document.getElementById("live"), me = a.switch;
if (me && !a.timeline) {
  const e = a.state === "live" || a.state === "waiting";
  F.setAttribute("aria-pressed", String(e)), F.title = e ? "Show the newest saved version" : "Show the live draft", F.hidden = !1, F.addEventListener("click", () => {
    const t = new URL(me, location.href);
    t.search = location.search, t.hash = location.hash, location.assign(t.href);
  });
}
const P = document.getElementById("share"), c = document.getElementById("share-pop");
a.share && (P.hidden = !1);
let A = [], le = !0, pe = null;
function de() {
  return pe ??= import("./chunks/share-CHXMdTtz.js"), pe;
}
function De() {
  return a.share ? {
    scopes: a.share.scopes,
    shares: A,
    version: a.share.version,
    latest: le
  } : null;
}
function kt(e) {
  const t = e.closest("[data-share]");
  if (t) return `action:${t.dataset.share ?? ""}:${t.dataset.id ?? ""}`;
  const n = e;
  return n.name === "share-version" ? `radio:${n.value}` : null;
}
function Lt(e) {
  const [t, n, r] = e.split(":");
  if (t === "radio") {
    c.querySelector(`input[value="${n}"]`)?.focus();
    return;
  }
  if (t !== "action") return;
  const o = [...c.querySelectorAll(`[data-share="${n}"]`)];
  (o.find((i) => i.dataset.id === r) ?? o[0])?.focus();
}
async function $() {
  const e = De();
  if (!e || c.hidden) return;
  const t = await de();
  if (c.hidden) return;
  const n = c.ownerDocument.activeElement, r = n && c.contains(n) ? kt(n) : null;
  t.renderPopover(c, e), r && Lt(r);
}
function ue() {
  c.hidden || (c.hidden = !0, c.replaceChildren(), P.setAttribute("aria-expanded", "false"));
}
async function St() {
  if (a.share) {
    c.hidden = !1, P.setAttribute("aria-expanded", "true"), await $(), c.querySelector("input, button")?.focus();
    try {
      A = (await (await de()).listShares(a.share)).shares, await $();
    } catch (e) {
      j(e instanceof Error ? e.message : String(e));
    }
  }
}
P.addEventListener("click", () => {
  c.hidden ? St() : ue();
});
function At(e) {
  return e instanceof Error ? e.message : String(e);
}
c.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-share]"), n = t?.dataset.share;
  if (!n || !t || !a.share) return;
  const r = await de(), o = t;
  try {
    if (n === "make") {
      o.disabled = !0;
      const i = await r.makeShare(a.share, le ? 0 : a.share.version);
      A = [...A.filter((d) => d.id !== i.id), i], await $(), c.querySelector('[data-share="copy"]')?.focus();
      return;
    }
    if (n === "copy") {
      const i = De(), d = i ? r.currentShare(i) : void 0;
      if (!d) return;
      if (await r.copyText(document, d.url)) {
        o.textContent = "Copied";
        return;
      }
      const u = c.querySelector(".link a");
      if (u) {
        const p = document.createRange();
        p.selectNodeContents(u);
        const L = window.getSelection();
        L?.removeAllRanges(), L?.addRange(p);
      }
      return;
    }
    if (n === "revoke") {
      o.disabled = !0;
      const i = t.dataset.id ?? "";
      await r.revokeShare(a.share, i), A = A.filter((d) => d.id !== i), await $();
    }
  } catch (i) {
    o.disabled = !1, j(At(i));
  }
});
c.addEventListener("change", (e) => {
  const t = e.target;
  t.name === "share-version" && (le = t.value === "latest", $());
});
c.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault(), ue(), P.focus();
    return;
  }
  if (e.key !== "Tab") return;
  const t = [...c.querySelectorAll("input, button, a[href]")].filter(
    (o) => !o.disabled
  ), n = t[0], r = t[t.length - 1];
  !n || !r || (e.shiftKey && document.activeElement === n ? (e.preventDefault(), r.focus()) : !e.shiftKey && document.activeElement === r && (e.preventDefault(), n.focus()));
});
document.addEventListener("pointerdown", (e) => {
  c.hidden || e.target === P || c.contains(e.target) || ue();
});
window.addEventListener("message", (e) => {
  if (!g.contentWindow || e.source !== g.contentWindow) return;
  const t = e.data;
  if (!s(t) || t.v !== K || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && dt(n);
      return;
    case "request":
      ht(n);
      return;
    case "event":
      vt(n);
      return;
    case "cancel":
      typeof n.id == "string" && R.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", ke);
if (a.reload) {
  const e = new EventSource(a.reload);
  e.onmessage = () => {
    ee || O();
  }, e.addEventListener("files", (t) => {
    if (ee) return;
    z === "waiting" && (z = "live", re(document, oe()));
    const n = it(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (_ || G) {
      l(y("files.changed", { paths: n }));
      return;
    }
    T = !0, x === "done" && O();
  }), e.addEventListener("timeline", (t) => {
    Ue(t.data);
  });
}
O();
