import { P as Q } from "./chunks/protocol-CjGOsxoK.js";
const Ze = {
  pdf: "pdf",
  png: "png",
  html: "html",
  md: "md",
  docx: "docx"
}, Ye = {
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
function et(e) {
  return e === "canvas" || e === "doc" ? e : "page";
}
function tt(e, t, n) {
  return Ye[et(e)].filter(
    (r) => t.includes(r.format) && (r.board !== !0 || n !== void 0)
  );
}
function nt(e) {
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
function Ae(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
async function Te(e, t) {
  const r = (await e.json().catch(() => null))?.error?.message;
  return new Error(
    typeof r == "string" && r !== "" ? r : `the ${t} answered ${e.status}`
  );
}
async function rt(e, t, n) {
  const r = new URL(e.url, location.href);
  r.searchParams.set("format", t.format), t.board === !0 && n !== void 0 && r.searchParams.set("board", n);
  const o = await fetch(r);
  if (!o.ok) throw await Te(o, "export");
  const i = await o.blob(), d = Ae(
    nt(o.headers.get("content-disposition")) || `export.${Ze[t.format] ?? "bin"}`
  ), u = URL.createObjectURL(i), g = document.createElement("a");
  g.href = u, g.download = d, document.body.appendChild(g), g.click(), g.remove(), setTimeout(() => URL.revokeObjectURL(u), 1e3);
}
function ot(e) {
  return e ? [e.agent, e.title ? `“${e.title}”` : ""].filter((t) => t !== "").join(" · ") : "";
}
function at(e) {
  const t = ot(e.session), n = t ? `Linked · ${t}` : "Linked";
  switch (e.state) {
    case "none":
      return { symbol: "○", text: "Not linked", state: "" };
    case "broken":
      return { symbol: "✕", text: t ? `Link broken · ${t}` : "Link broken", state: "" };
    case "live":
      return { symbol: "●", text: n, state: "live" };
    case "queued":
      return { symbol: "◐", text: n, state: "queued" };
  }
}
async function it(e) {
  const t = await fetch(e.url);
  if (!t.ok) throw await Te(t, "session route");
  return await t.json();
}
const st = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#1FB386" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#1FB386"/></svg>', Ie = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#5AAEE8" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#E9EAEE"/></svg>', ct = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#E9A21A" stroke-width="3.2" stroke-dasharray="5 4"/></svg>', lt = { saved: Ie, live: st, waiting: ct };
function dt(e) {
  return /^data:([^;,]+)/.exec(e)?.[1] ?? "";
}
function ut(e) {
  const t = lt[e] ?? Ie;
  return `data:image/svg+xml,${encodeURIComponent(t.trim())}`;
}
function ft(e) {
  return e.icon?.startsWith("data:image/") ? { href: e.icon, type: dt(e.icon) } : { href: ut(e.state), type: "image/svg+xml" };
}
function ht(e, t) {
  switch (e) {
    case "live":
      return `Live · ${t}`;
    case "waiting":
      return `Waiting · ${t}`;
    default:
      return t;
  }
}
function mt(e, t, n) {
  return e !== "saved" ? "Live draft" : t <= 0 ? "" : n <= 0 ? `v${t}` : t >= n ? `v${t} · latest` : `v${t} of ${n}`;
}
function pt(e, t) {
  return e ? `In progress · ${t}` : t;
}
function le(e, t) {
  e.title = t.timeline ? pt(t.state === "live", t.title) : ht(t.state, t.title);
  const n = e.getElementById("chip");
  if (n) {
    const o = t.timeline ? "" : mt(t.state, t.n, t.of);
    n.textContent = o, n.hidden = o === "", n.classList.toggle("live", !t.timeline && t.state !== "saved");
  }
  const r = e.getElementById("icon");
  if (r) {
    const { href: o, type: i } = ft(t);
    r.setAttribute("href", o), r.setAttribute("type", i);
  }
}
const Ee = 64 * 1024 * 1024, oe = 1e4;
function s(e) {
  return typeof e == "object" && e !== null;
}
const Pe = document.getElementById("trebi-host");
if (!Pe) throw new Error("host.html has no #trebi-host config");
const a = JSON.parse(Pe.textContent ?? "{}"), Ce = document.getElementById("shell"), Re = document.getElementById("progress"), re = document.getElementById("banner"), _ = document.getElementById("confirm"), gt = document.getElementById("confirm-text"), yt = document.getElementById("confirm-once"), q = document.getElementById("play"), S = document.getElementById("updated"), vt = document.getElementById("updated-text"), wt = document.getElementById("updated-show"), bt = document.getElementById("updated-close");
let y = document.getElementById("page");
const N = a.type === "canvas";
N && (q.hidden = !1);
let G = a.state === "live" || a.state === "waiting" ? a.state : "saved";
function de() {
  return {
    state: G,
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
le(document, de());
const $e = ["allow-scripts"];
a.popups && $e.push("allow-popups", "allow-popups-to-escape-sandbox");
y.setAttribute("sandbox", $e.join(" "));
q.disabled = !0;
function l(e) {
  y.contentWindow?.postMessage(e, "*");
}
function v(e, t) {
  return { v: Q, type: "event", name: e, data: t };
}
function h(e, t, n, r) {
  return {
    v: Q,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let H = null;
function B(e) {
  re.textContent = e, re.hidden = !1, H !== null && clearTimeout(H), H = setTimeout(() => {
    re.hidden = !0, H = null;
  }, oe);
}
function Et(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
const ae = !!a.timeline && !a.follow;
function Oe() {
  const e = new URL(a.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), a.reload && !ae && e.searchParams.set("live", "1");
  const n = Et(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let Z = null, Y = !1, P = !1;
function xt(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function _e() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  l(v("theme", { mode: e ? "dark" : "light" }));
}
let x = "wait", w = null;
function kt(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: oe } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: oe };
  }
  return { state: e, after: 0 };
}
function W(e) {
  if (x === "done") return;
  const t = kt(x, e);
  x = t.state, (t.after > 0 || x === "done") && (w !== null && clearTimeout(w), w = null), t.after > 0 && (w = setTimeout(() => {
    w = null, W("timeout");
  }, t.after)), x === "done" && (Re.hidden = !0, Ce.setAttribute("aria-busy", "false"), P && !Y && (P = !1, D()));
}
function je(e) {
  const t = Z ?? { x: 0, y: 0 };
  return e ? v("scroll.restore", { x: t.x, y: t.y, anchor: e }) : v("scroll.restore", { x: t.x, y: t.y });
}
function Ue() {
  K = null, ee = !1, q.disabled = !0, Y = !1, P = !1, x = "wait", w !== null && clearTimeout(w), w = null, Ce.setAttribute("aria-busy", "true");
}
let A = null;
function D(e) {
  A?.remove(), A = null;
  const t = y.cloneNode(!1);
  t.addEventListener("load", () => {
    W("load"), (Z || e) && l(je(e));
  }), t.src = Oe(), y.replaceWith(t), y = t, Ue(), Re.hidden = !1;
}
function Lt(e) {
  A?.remove();
  const t = y.cloneNode(!1);
  t.addEventListener("load", () => {
    W("load"), (Z || e) && l(je(e)), A?.remove(), A = null;
  });
  const n = y;
  n.removeAttribute("id"), n.className = "stale", A = n, t.src = Oe(), n.after(t), y = t, Ue();
}
let K = null, ee = !1;
function St(e) {
  return a.bridge ? (K ??= fetch(a.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: a.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !s(n) || n.type !== "ready")
      throw new Error(Ne(t.status, n));
    return n;
  }).catch((t) => {
    throw K = null, t;
  }), K) : Promise.reject(new Error("the page has no bridge"));
}
async function Bt(e) {
  W("hello");
  try {
    let t;
    if (a.ready) t = a.ready;
    else if (a.bridge) t = await St(e);
    else return;
    l(t), _e(), N && (ee = !0, q.disabled = !1, We());
  } catch (t) {
    B(t instanceof Error ? t.message : String(t));
  }
}
const j = /* @__PURE__ */ new Set();
function Ne(e, t) {
  const n = s(t) && s(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function De(e, t, n) {
  const r = s(n) && s(n.error) ? n.error : {}, o = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", i = s(r.details) ? r.details : void 0;
  return h(e, o, Ne(t, n), i);
}
async function Me(e, t) {
  return gt.textContent = e, yt.textContent = t, _.returnValue = "", _.showModal(), new Promise((n) => {
    _.addEventListener(
      "close",
      () => {
        n(_.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function At(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = s(e.display) ? e.display : {}, o = typeof r.subject == "string" ? r.subject : "", i = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", d = [t, n, o].filter((u) => u !== "");
  return d.length > 0 ? d.join(`
`) : `The page wants to run ${i}.`;
}
async function Tt(e, t) {
  const n = typeof t.confirm_id == "string" ? t.confirm_id : "";
  if (n === "") return h(e, "invalid", "The confirm has no id.");
  let r;
  try {
    r = await fetch(`${a.bridge}/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: a.cap, confirm_id: n, decision: "once" })
    });
  } catch {
    return h(e, "unavailable", "The call did not reach the host.");
  }
  const o = await r.json().catch(() => null);
  return r.ok && s(o) && o.type === "response" ? o : r.ok && s(o) && o.decision === "deny" ? h(e, "denied", "The person did not allow this change.") : De(e, r.status, o);
}
async function It(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const o = await $t(e);
    j.has(t) || l(o);
    return;
  }
  if (!a.bridge) {
    l(h(t, "not_allowed", "This page has no bridge."));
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
    j.has(t) || l(h(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!j.has(t)) {
    if (n.status === 202) {
      const o = s(r) && s(r.error) ? r.error : {};
      l(
        h(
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
      if (!await Me(At(o), "Allow once")) {
        l(h(t, "denied", "The person did not allow this change."));
        return;
      }
      const d = await Tt(t, o);
      j.has(t) || l(d);
      return;
    }
    if (n.ok && s(r) && r.type === "response") {
      l(r);
      return;
    }
    l(De(t, n.status, r));
  }
}
function Pt(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function Ct(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
const O = [];
function Rt(e) {
  for (; O.length > 0 && e - (O[0] ?? e) >= 6e4; ) O.shift();
  const t = O.length < 3;
  return O.push(e), t;
}
async function $t(e) {
  const t = e.id;
  if (e.method !== "save") return h(t, "invalid", `downloads has no method ${e.method}`);
  const n = s(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", o = typeof n.mime == "string" ? n.mime : "application/octet-stream", i = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (i === null)
    return h(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (Pt(i) > Ee)
    return h(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: Ee
    });
  if (!(Rt(Date.now()) || await Me("This page saves many files. Allow it to save another?", "Allow"))) return h(t, "denied", "The person did not allow the download.");
  let u;
  try {
    u = Ct(i);
  } catch {
    return h(t, "invalid", "content_base64 is not valid");
  }
  const g = Ae(r), R = URL.createObjectURL(new Blob([u.buffer], { type: o })), $ = document.createElement("a");
  return $.href = R, $.download = g, document.body.appendChild($), $.click(), $.remove(), setTimeout(() => URL.revokeObjectURL(R), 1e3), { v: Q, type: "response", id: t, result: { name: g, bytes: u.length } };
}
function qe(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function X() {
  return new URL(location.href).searchParams.get("board");
}
let b;
function xe(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function We() {
  if (!ee) return;
  const e = X();
  qe(e) ? (b = e, l(v("canvas.play", { board: e }))) : (b = void 0, l(v("canvas.stop")));
}
function Ot(e) {
  switch (e.name) {
    case "page.ready":
      W("ready");
      return;
    case "page.error": {
      const t = s(e.data) ? e.data : {};
      typeof t.message == "string" && B(t.message);
      return;
    }
    case "canvas.open": {
      const t = s(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = X();
      b = qe(t) ? t : void 0, N && b !== void 0 && n !== t && xe(t, n !== null);
      return;
    }
    case "canvas.close":
      b = void 0, N && X() !== null && xe(null, !1);
      return;
    case "canvas.link": {
      const t = s(e.data) ? e.data : {};
      typeof t.href == "string" && /^https?:/i.test(t.href) && window.open(t.href, "_blank", "noopener");
      return;
    }
    case "page.scroll": {
      const t = s(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && (Z = {
        x: t.x,
        y: t.y,
        ...s(t.anchor) ? { anchor: t.anchor } : {}
      });
      return;
    }
    case "page.live": {
      if (!s(e.data) || e.data.patch !== !0) return;
      Y = !0, P && (P = !1, D());
      return;
    }
    case "page.patched": {
      const t = s(e.data) ? e.data : {}, n = Array.isArray(t.changes) ? t.changes : [];
      _t(n, typeof t.board == "string" ? t.board : void 0);
      return;
    }
    case "page.remount": {
      const t = s(e.data) ? e.data : {};
      Lt(s(t.anchor) ? t.anchor : void 0);
      return;
    }
  }
}
let I = null, V = [], ie, Fe = 0;
function _t(e, t) {
  const n = t === void 0 ? e : e.filter((i) => i.kind === "board"), r = [...new Set(n.map((i) => i.label).filter((i) => i !== ""))];
  if (r.length === 0) return;
  const o = r.slice(0, 2).join(", ");
  vt.textContent = r.length > 2 ? `Updated · ${o} +${r.length - 2}` : `Updated · ${o}`, V = e.map((i) => i.target).filter((i) => i !== ""), ie = t, Fe = 0, S.hidden = !1, ue();
}
function ue() {
  I !== null && clearTimeout(I), I = setTimeout(he, 8e3);
}
function fe() {
  I !== null && (clearTimeout(I), I = null);
}
function he() {
  fe(), S.hidden = !0;
}
S.addEventListener("pointerenter", fe);
S.addEventListener("pointerleave", ue);
S.addEventListener("focusin", fe);
S.addEventListener("focusout", ue);
wt.addEventListener("click", () => {
  ie !== void 0 ? l(v("live.jump", { board: ie })) : V.length > 0 && l(v("live.jump", { target: V[Fe++ % V.length] }));
});
bt.addEventListener("click", he);
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !S.hidden && he();
});
q.addEventListener("click", () => {
  ee && l(v("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || _.open || X() === null || (b = void 0, l(v("canvas.stop")));
});
window.addEventListener("popstate", We);
const E = document.getElementById("export"), p = document.getElementById("export-menu");
a.export && a.export.formats.length > 0 && (E.hidden = !1);
function te() {
  p.hidden || (p.hidden = !0, p.replaceChildren(), E.setAttribute("aria-expanded", "false"));
}
async function jt(e, t, n, r) {
  if (n.getAttribute("aria-busy") !== "true") {
    n.setAttribute("aria-busy", "true"), r.hidden = !1;
    try {
      await rt(e, t, b), te(), E.focus();
    } catch (o) {
      B(o instanceof Error ? o.message : String(o));
    } finally {
      n.removeAttribute("aria-busy"), r.hidden = !0;
    }
  }
}
function He() {
  const e = a.export;
  if (!e) return;
  const t = tt(a.type, e.formats, b);
  t.length !== 0 && (p.replaceChildren(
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
        jt(e, n, r, u);
      }), r;
    })
  ), p.hidden = !1, E.setAttribute("aria-expanded", "true"), p.querySelector(".row")?.focus());
}
E.addEventListener("click", () => {
  p.hidden ? He() : te();
});
E.addEventListener("keydown", (e) => {
  e.key === "ArrowDown" && (e.preventDefault(), p.hidden && He());
});
p.addEventListener("keydown", (e) => me(e, p, E, te));
function me(e, t, n, r) {
  const o = [...t.querySelectorAll(".row")], i = o.indexOf(document.activeElement);
  switch (e.key) {
    case "ArrowDown":
      e.preventDefault(), o[(i + 1) % o.length]?.focus();
      return;
    case "ArrowUp":
      e.preventDefault(), o[i < 1 ? o.length - 1 : i - 1]?.focus();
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
const m = {
  btn: document.getElementById("versions"),
  text: document.getElementById("versions-text"),
  menu: document.getElementById("versions-menu"),
  go: document.getElementById("to-latest"),
  since: document.getElementById("since"),
  sinceText: document.getElementById("since-text"),
  sinceShow: document.getElementById("since-show")
}, ze = {
  follow: !!a.follow,
  n: a.n ?? 0,
  latestURL: a.latest_url ?? "",
  versionURL: a.version_url ?? ""
};
let se, Je = null, z = null;
function F() {
  return z || (z = import("./chunks/versions-DpqSsdhT.js"), z.then((e) => {
    Je = e;
  })), z;
}
async function Ke(e) {
  const t = await F(), n = t.readTimeline(e);
  n && (se = n, G = t.inProgress(n) ? "live" : "saved", le(document, de()), t.renderHeader(m, ze, n));
}
a.timeline && Ke(a.timeline);
function pe() {
  Je?.closeMenu(m);
}
m.btn.addEventListener("click", () => {
  m.menu.hidden ? F().then((e) => {
    se && e.openMenu(m, ze, se);
  }) : pe();
});
m.menu.addEventListener(
  "keydown",
  (e) => me(e, m.menu, m.btn, pe)
);
function Ve(e) {
  F().then((t) => location.assign(t.withQuery(e, location)));
}
m.go.addEventListener("click", () => {
  a.latest_url && Ve(a.latest_url);
});
m.sinceShow.addEventListener("click", () => {
  a.latest_url && Ve(a.latest_url);
});
function Ut(e) {
  a.version_url && F().then(
    (t) => location.assign(t.versionHref(a.version_url ?? "", e, location))
  );
}
async function Nt() {
  if (!a.snapshot) throw new Error("The page has no snapshot route.");
  return (await (await F()).postSnapshot(a.snapshot)).version;
}
window.trebiHost = { freezeAt: Ut, snapshotNow: Nt };
document.addEventListener("pointerdown", (e) => {
  !p.hidden && e.target !== E && !p.contains(e.target) && te(), !m.menu.hidden && e.target !== m.btn && !m.menu.contains(e.target) && pe(), !f.hidden && !k.contains(e.target) && !f.contains(e.target) && ne();
});
const J = document.getElementById("live"), ke = a.switch;
if (ke && !a.timeline) {
  const e = a.state === "live" || a.state === "waiting";
  J.setAttribute("aria-pressed", String(e)), J.title = e ? "Show the newest saved version" : "Show the live draft", J.hidden = !1, J.addEventListener("click", () => {
    const t = new URL(ke, location.href);
    t.search = location.search, t.hash = location.hash, location.assign(t.href);
  });
}
const C = document.getElementById("share"), c = document.getElementById("share-pop");
a.share && (C.hidden = !1);
let T = [], ge = !0, Le = null;
function ye() {
  return Le ??= import("./chunks/share-BcRW8O5e.js"), Le;
}
function Ge() {
  return a.share ? {
    scopes: a.share.scopes,
    shares: T,
    version: a.share.version,
    latest: ge
  } : null;
}
function Dt(e) {
  const t = e.closest("[data-share]");
  if (t) return `action:${t.dataset.share ?? ""}:${t.dataset.id ?? ""}`;
  const n = e;
  return n.name === "share-version" ? `radio:${n.value}` : null;
}
function Mt(e) {
  const [t, n, r] = e.split(":");
  if (t === "radio") {
    c.querySelector(`input[value="${n}"]`)?.focus();
    return;
  }
  if (t !== "action") return;
  const o = [...c.querySelectorAll(`[data-share="${n}"]`)];
  (o.find((i) => i.dataset.id === r) ?? o[0])?.focus();
}
async function M() {
  const e = Ge();
  if (!e || c.hidden) return;
  const t = await ye();
  if (c.hidden) return;
  const n = c.ownerDocument.activeElement, r = n && c.contains(n) ? Dt(n) : null;
  t.renderPopover(c, e), r && Mt(r);
}
function ve() {
  c.hidden || (c.hidden = !0, c.replaceChildren(), C.setAttribute("aria-expanded", "false"));
}
async function qt() {
  if (a.share) {
    c.hidden = !1, C.setAttribute("aria-expanded", "true"), await M(), c.querySelector("input, button")?.focus();
    try {
      T = (await (await ye()).listShares(a.share)).shares, await M();
    } catch (e) {
      B(e instanceof Error ? e.message : String(e));
    }
  }
}
C.addEventListener("click", () => {
  c.hidden ? qt() : ve();
});
function we(e) {
  return e instanceof Error ? e.message : String(e);
}
c.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-share]"), n = t?.dataset.share;
  if (!n || !t || !a.share) return;
  const r = await ye(), o = t;
  try {
    if (n === "make") {
      o.disabled = !0;
      const i = await r.makeShare(a.share, ge ? 0 : a.share.version);
      T = [...T.filter((d) => d.id !== i.id), i], await M(), c.querySelector('[data-share="copy"]')?.focus();
      return;
    }
    if (n === "copy") {
      const i = Ge(), d = i ? r.currentShare(i) : void 0;
      if (!d) return;
      if (await r.copyText(document, d.url)) {
        o.textContent = "Copied";
        return;
      }
      const u = c.querySelector(".link a");
      if (u) {
        const g = document.createRange();
        g.selectNodeContents(u);
        const R = window.getSelection();
        R?.removeAllRanges(), R?.addRange(g);
      }
      return;
    }
    if (n === "revoke") {
      o.disabled = !0;
      const i = t.dataset.id ?? "";
      await r.revokeShare(a.share, i), T = T.filter((d) => d.id !== i), await M();
    }
  } catch (i) {
    o.disabled = !1, B(we(i));
  }
});
c.addEventListener("change", (e) => {
  const t = e.target;
  t.name === "share-version" && (ge = t.value === "latest", M());
});
function Xe(e, t) {
  if (e.key !== "Tab") return;
  const n = [...t.querySelectorAll("button, input, a[href]")].filter(
    (i) => !i.disabled
  ), r = n[0], o = n[n.length - 1];
  !r || !o || (e.shiftKey && document.activeElement === r ? (e.preventDefault(), o.focus()) : !e.shiftKey && document.activeElement === o && (e.preventDefault(), r.focus()));
}
c.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault(), ve(), C.focus();
    return;
  }
  Xe(e, c);
});
const k = document.getElementById("session"), Wt = document.getElementById("session-sym"), Ft = document.getElementById("session-text"), Ht = document.getElementById("session-state"), f = document.getElementById("session-pop"), L = a.session;
let U = { state: "none" }, ce = [], Se = null;
function be() {
  return Se ??= import("./chunks/session-DdhQ8BDv.js"), Se;
}
async function Qe(e) {
  U = e;
  const t = at(U);
  Wt.textContent = t.symbol, Ft.textContent = t.text, Ht.textContent = t.state ? `· ${t.state}` : "", k.dataset.state = U.state, k.hidden = !1, f.hidden || (await be()).renderPicker(f, U, ce);
}
function Be() {
  L && it(L).then(Qe).catch(() => {
  });
}
function ne() {
  f.hidden || (f.hidden = !0, f.replaceChildren(), k.setAttribute("aria-expanded", "false"));
}
async function zt(e) {
  f.hidden = !1, k.setAttribute("aria-expanded", "true"), f.focus();
  try {
    const t = await be();
    ce = await t.listSessions(e), t.renderPicker(f, U, ce);
  } catch (t) {
    ne(), B(we(t));
  }
}
if (L) {
  Be();
  const e = () => {
    document.visibilityState === "visible" && Be();
  };
  setInterval(e, 2e4), document.addEventListener("visibilitychange", e);
}
k.addEventListener("click", () => {
  L && (f.hidden ? zt(L) : ne());
});
f.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-session]");
  if (!(!t || !L))
    try {
      const n = await be();
      Qe(await n.setLink(L, t.dataset.session ?? ""));
    } catch (n) {
      B(we(n));
    }
});
f.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    Xe(e, f);
    return;
  }
  me(e, f, k, ne);
});
document.addEventListener("pointerdown", (e) => {
  c.hidden || e.target === C || c.contains(e.target) || ve();
});
window.addEventListener("message", (e) => {
  if (!y.contentWindow || e.source !== y.contentWindow) return;
  const t = e.data;
  if (!s(t) || t.v !== Q || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && Bt(n);
      return;
    case "request":
      It(n);
      return;
    case "event":
      Ot(n);
      return;
    case "cancel":
      typeof n.id == "string" && j.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", _e);
if (a.reload) {
  const e = new EventSource(a.reload);
  e.onmessage = () => {
    ae || D();
  }, e.addEventListener("files", (t) => {
    if (ae) return;
    G === "waiting" && (G = "live", le(document, de()));
    const n = xt(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (N || Y) {
      l(v("files.changed", { paths: n }));
      return;
    }
    P = !0, x === "done" && D();
  }), e.addEventListener("timeline", (t) => {
    Ke(t.data);
  });
}
D();
