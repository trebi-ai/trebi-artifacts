import { P as H } from "./chunks/protocol-CjGOsxoK.js";
const Te = {
  pdf: "pdf",
  png: "png",
  html: "html",
  md: "md",
  docx: "docx"
}, Pe = {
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
function Ce(e) {
  return e === "canvas" || e === "doc" ? e : "page";
}
function Re(e, t, n) {
  return Pe[Ce(e)].filter(
    (r) => t.includes(r.format) && (r.board !== !0 || n !== void 0)
  );
}
function Oe(e) {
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
function ce(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
async function Ie(e, t, n) {
  const r = new URL(e.url, location.href);
  r.searchParams.set("format", t.format), t.board === !0 && n !== void 0 && r.searchParams.set("board", n);
  const a = await fetch(r);
  if (!a.ok) {
    const y = (await a.json().catch(() => null))?.error?.message;
    throw new Error(
      typeof y == "string" && y !== "" ? y : `the export answered ${a.status}`
    );
  }
  const i = await a.blob(), d = ce(
    Oe(a.headers.get("content-disposition")) || `export.${Te[t.format] ?? "bin"}`
  ), u = URL.createObjectURL(i), m = document.createElement("a");
  m.href = u, m.download = d, document.body.appendChild(m), m.click(), m.remove(), setTimeout(() => URL.revokeObjectURL(u), 1e3);
}
const $e = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#1FB386" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#1FB386"/></svg>', le = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#5AAEE8" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#E9EAEE"/></svg>', je = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#E9A21A" stroke-width="3.2" stroke-dasharray="5 4"/></svg>', De = { saved: le, live: $e, waiting: je };
function Ue(e) {
  return /^data:([^;,]+)/.exec(e)?.[1] ?? "";
}
function Ne(e) {
  const t = De[e] ?? le;
  return `data:image/svg+xml,${encodeURIComponent(t.trim())}`;
}
function _e(e) {
  return e.icon?.startsWith("data:image/") ? { href: e.icon, type: Ue(e.icon) } : { href: Ne(e.state), type: "image/svg+xml" };
}
function Me(e, t) {
  switch (e) {
    case "live":
      return `Live · ${t}`;
    case "waiting":
      return `Waiting · ${t}`;
    default:
      return t;
  }
}
function qe(e, t, n) {
  return e !== "saved" ? "Live draft" : t <= 0 ? "" : n <= 0 ? `v${t}` : t >= n ? `v${t} · latest` : `v${t} of ${n}`;
}
function de(e, t) {
  e.title = Me(t.state, t.title);
  const n = e.getElementById("chip");
  if (n) {
    const a = qe(t.state, t.n, t.of);
    n.textContent = a, n.hidden = a === "", n.classList.toggle("live", t.state !== "saved");
  }
  const r = e.getElementById("icon");
  if (r) {
    const { href: a, type: i } = _e(t);
    r.setAttribute("href", a), r.setAttribute("type", i);
  }
}
const ae = 64 * 1024 * 1024, V = 1e4;
function s(e) {
  return typeof e == "object" && e !== null;
}
const ue = document.getElementById("trebi-host");
if (!ue) throw new Error("host.html has no #trebi-host config");
const o = JSON.parse(ue.textContent ?? "{}"), fe = document.getElementById("shell"), he = document.getElementById("progress"), G = document.getElementById("banner"), C = document.getElementById("confirm"), Fe = document.getElementById("confirm-text"), We = document.getElementById("confirm-once"), D = document.getElementById("play"), x = document.getElementById("updated"), He = document.getElementById("updated-text"), ze = document.getElementById("updated-show"), Je = document.getElementById("updated-close");
let p = document.getElementById("page");
const O = o.type === "canvas";
O && (D.hidden = !1);
let X = o.state === "live" || o.state === "waiting" ? o.state : "saved";
function me() {
  return { state: X, title: o.title, n: o.n ?? 0, of: o.of ?? 0, icon: o.icon };
}
if (o.title) {
  const e = document.getElementById("title");
  e && (e.textContent = o.title);
}
de(document, me());
const pe = ["allow-scripts"];
o.popups && pe.push("allow-popups", "allow-popups-to-escape-sandbox");
p.setAttribute("sandbox", pe.join(" "));
D.disabled = !0;
function l(e) {
  p.contentWindow?.postMessage(e, "*");
}
function g(e, t) {
  return { v: H, type: "event", name: e, data: t };
}
function f(e, t, n, r) {
  return {
    v: H,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let _ = null;
function U(e) {
  G.textContent = e, G.hidden = !1, _ !== null && clearTimeout(_), _ = setTimeout(() => {
    G.hidden = !0, _ = null;
  }, V);
}
function Ke(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
function ge() {
  const e = new URL(o.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), o.reload && e.searchParams.set("live", "1");
  const n = Ke(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let z = null, J = !1, B = !1;
function Ge(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function ye() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  l(g("theme", { mode: e ? "dark" : "light" }));
}
let E = "wait", v = null;
function Ve(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: V } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: V };
  }
  return { state: e, after: 0 };
}
function N(e) {
  if (E === "done") return;
  const t = Ve(E, e);
  E = t.state, (t.after > 0 || E === "done") && (v !== null && clearTimeout(v), v = null), t.after > 0 && (v = setTimeout(() => {
    v = null, N("timeout");
  }, t.after)), E === "done" && (he.hidden = !0, fe.setAttribute("aria-busy", "false"), B && !J && (B = !1, I()));
}
function ve(e) {
  const t = z ?? { x: 0, y: 0 };
  return e ? g("scroll.restore", { x: t.x, y: t.y, anchor: e }) : g("scroll.restore", { x: t.x, y: t.y });
}
function we() {
  q = null, K = !1, D.disabled = !0, J = !1, B = !1, E = "wait", v !== null && clearTimeout(v), v = null, fe.setAttribute("aria-busy", "true");
}
let L = null;
function I(e) {
  L?.remove(), L = null;
  const t = p.cloneNode(!1);
  t.addEventListener("load", () => {
    N("load"), (z || e) && l(ve(e));
  }), t.src = ge(), p.replaceWith(t), p = t, we(), he.hidden = !1;
}
function Xe(e) {
  L?.remove();
  const t = p.cloneNode(!1);
  t.addEventListener("load", () => {
    N("load"), (z || e) && l(ve(e)), L?.remove(), L = null;
  });
  const n = p;
  n.removeAttribute("id"), n.className = "stale", L = n, t.src = ge(), n.after(t), p = t, we();
}
let q = null, K = !1;
function Ze(e) {
  return o.bridge ? (q ??= fetch(o.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: o.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !s(n) || n.type !== "ready")
      throw new Error(be(t.status, n));
    return n;
  }).catch((t) => {
    throw q = null, t;
  }), q) : Promise.reject(new Error("the page has no bridge"));
}
async function Qe(e) {
  N("hello");
  try {
    let t;
    if (o.ready) t = o.ready;
    else if (o.bridge) t = await Ze(e);
    else return;
    l(t), ye(), O && (K = !0, D.disabled = !1, Le());
  } catch (t) {
    U(t instanceof Error ? t.message : String(t));
  }
}
const R = /* @__PURE__ */ new Set();
function be(e, t) {
  const n = s(t) && s(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function Ee(e, t, n) {
  const r = s(n) && s(n.error) ? n.error : {}, a = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", i = s(r.details) ? r.details : void 0;
  return f(e, a, be(t, n), i);
}
async function xe(e, t) {
  return Fe.textContent = e, We.textContent = t, C.returnValue = "", C.showModal(), new Promise((n) => {
    C.addEventListener(
      "close",
      () => {
        n(C.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function Ye(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = s(e.display) ? e.display : {}, a = typeof r.subject == "string" ? r.subject : "", i = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", d = [t, n, a].filter((u) => u !== "");
  return d.length > 0 ? d.join(`
`) : `The page wants to run ${i}.`;
}
async function et(e, t) {
  const n = typeof t.confirm_id == "string" ? t.confirm_id : "";
  if (n === "") return f(e, "invalid", "The confirm has no id.");
  let r;
  try {
    r = await fetch(`${o.bridge}/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: o.cap, confirm_id: n, decision: "once" })
    });
  } catch {
    return f(e, "unavailable", "The call did not reach the host.");
  }
  const a = await r.json().catch(() => null);
  return r.ok && s(a) && a.type === "response" ? a : r.ok && s(a) && a.decision === "deny" ? f(e, "denied", "The person did not allow this change.") : Ee(e, r.status, a);
}
async function tt(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const a = await ot(e);
    R.has(t) || l(a);
    return;
  }
  if (!o.bridge) {
    l(f(t, "not_allowed", "This page has no bridge."));
    return;
  }
  let n;
  try {
    n = await fetch(o.bridge, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: o.cap, request: e })
    });
  } catch {
    R.has(t) || l(f(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!R.has(t)) {
    if (n.status === 202) {
      const a = s(r) && s(r.error) ? r.error : {};
      l(
        f(
          t,
          "held",
          typeof a.message == "string" && a.message !== "" ? a.message : "The call is held.",
          s(r) ? r : void 0
        )
      );
      return;
    }
    if (n.status === 409 && s(r) && s(r.error) && r.error.code === "confirm_required") {
      const a = s(r.error.details) ? r.error.details : {};
      if (!await xe(Ye(a), "Allow once")) {
        l(f(t, "denied", "The person did not allow this change."));
        return;
      }
      const d = await et(t, a);
      R.has(t) || l(d);
      return;
    }
    if (n.ok && s(r) && r.type === "response") {
      l(r);
      return;
    }
    l(Ee(t, n.status, r));
  }
}
function nt(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function rt(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
const P = [];
function at(e) {
  for (; P.length > 0 && e - (P[0] ?? e) >= 6e4; ) P.shift();
  const t = P.length < 3;
  return P.push(e), t;
}
async function ot(e) {
  const t = e.id;
  if (e.method !== "save") return f(t, "invalid", `downloads has no method ${e.method}`);
  const n = s(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", a = typeof n.mime == "string" ? n.mime : "application/octet-stream", i = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (i === null)
    return f(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (nt(i) > ae)
    return f(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: ae
    });
  if (!(at(Date.now()) || await xe("This page saves many files. Allow it to save another?", "Allow"))) return f(t, "denied", "The person did not allow the download.");
  let u;
  try {
    u = rt(i);
  } catch {
    return f(t, "invalid", "content_base64 is not valid");
  }
  const m = ce(r), k = URL.createObjectURL(new Blob([u.buffer], { type: a })), y = document.createElement("a");
  return y.href = k, y.download = m, document.body.appendChild(y), y.click(), y.remove(), setTimeout(() => URL.revokeObjectURL(k), 1e3), { v: H, type: "response", id: t, result: { name: m, bytes: u.length } };
}
function ke(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function W() {
  return new URL(location.href).searchParams.get("board");
}
let w;
function oe(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function Le() {
  if (!K) return;
  const e = W();
  ke(e) ? (w = e, l(g("canvas.play", { board: e }))) : (w = void 0, l(g("canvas.stop")));
}
function it(e) {
  switch (e.name) {
    case "page.ready":
      N("ready");
      return;
    case "page.error": {
      const t = s(e.data) ? e.data : {};
      typeof t.message == "string" && U(t.message);
      return;
    }
    case "canvas.open": {
      const t = s(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = W();
      w = ke(t) ? t : void 0, O && w !== void 0 && n !== t && oe(t, n !== null);
      return;
    }
    case "canvas.close":
      w = void 0, O && W() !== null && oe(null, !1);
      return;
    case "canvas.link": {
      const t = s(e.data) ? e.data : {};
      typeof t.href == "string" && /^https?:/i.test(t.href) && window.open(t.href, "_blank", "noopener");
      return;
    }
    case "page.scroll": {
      const t = s(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && (z = {
        x: t.x,
        y: t.y,
        ...s(t.anchor) ? { anchor: t.anchor } : {}
      });
      return;
    }
    case "page.live": {
      if (!s(e.data) || e.data.patch !== !0) return;
      J = !0, B && (B = !1, I());
      return;
    }
    case "page.patched": {
      const t = s(e.data) ? e.data : {}, n = Array.isArray(t.changes) ? t.changes : [];
      st(n, typeof t.board == "string" ? t.board : void 0);
      return;
    }
    case "page.remount": {
      const t = s(e.data) ? e.data : {};
      Xe(s(t.anchor) ? t.anchor : void 0);
      return;
    }
  }
}
let A = null, F = [], Z, Se = 0;
function st(e, t) {
  const n = t === void 0 ? e : e.filter((i) => i.kind === "board"), r = [...new Set(n.map((i) => i.label).filter((i) => i !== ""))];
  if (r.length === 0) return;
  const a = r.slice(0, 2).join(", ");
  He.textContent = r.length > 2 ? `Updated · ${a} +${r.length - 2}` : `Updated · ${a}`, F = e.map((i) => i.target).filter((i) => i !== ""), Z = t, Se = 0, x.hidden = !1, Q();
}
function Q() {
  A !== null && clearTimeout(A), A = setTimeout(ee, 8e3);
}
function Y() {
  A !== null && (clearTimeout(A), A = null);
}
function ee() {
  Y(), x.hidden = !0;
}
x.addEventListener("pointerenter", Y);
x.addEventListener("pointerleave", Q);
x.addEventListener("focusin", Y);
x.addEventListener("focusout", Q);
ze.addEventListener("click", () => {
  Z !== void 0 ? l(g("live.jump", { board: Z })) : F.length > 0 && l(g("live.jump", { target: F[Se++ % F.length] }));
});
Je.addEventListener("click", ee);
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !x.hidden && ee();
});
D.addEventListener("click", () => {
  K && l(g("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || C.open || W() === null || (w = void 0, l(g("canvas.stop")));
});
window.addEventListener("popstate", Le);
const b = document.getElementById("export"), h = document.getElementById("export-menu");
o.export && o.export.formats.length > 0 && (b.hidden = !1);
function $() {
  h.hidden || (h.hidden = !0, h.replaceChildren(), b.setAttribute("aria-expanded", "false"));
}
async function ct(e, t, n, r) {
  if (n.getAttribute("aria-busy") !== "true") {
    n.setAttribute("aria-busy", "true"), r.hidden = !1;
    try {
      await Ie(e, t, w), $(), b.focus();
    } catch (a) {
      U(a instanceof Error ? a.message : String(a));
    } finally {
      n.removeAttribute("aria-busy"), r.hidden = !0;
    }
  }
}
function Ae() {
  const e = o.export;
  if (!e) return;
  const t = Re(o.type, e.formats, w);
  t.length !== 0 && (h.replaceChildren(
    ...t.map((n) => {
      const r = document.createElement("button");
      r.type = "button", r.className = "row", r.setAttribute("role", "menuitem");
      const a = document.createElement("span"), i = document.createElement("span");
      i.className = "label", i.textContent = n.label;
      const d = document.createElement("small");
      d.textContent = n.detail, a.append(i, d);
      const u = document.createElement("span");
      return u.className = "busy", u.hidden = !0, u.setAttribute("aria-hidden", "true"), r.append(a, u), r.addEventListener("click", () => {
        ct(e, n, r, u);
      }), r;
    })
  ), h.hidden = !1, b.setAttribute("aria-expanded", "true"), h.querySelector(".row")?.focus());
}
b.addEventListener("click", () => {
  h.hidden ? Ae() : $();
});
b.addEventListener("keydown", (e) => {
  e.key === "ArrowDown" && (e.preventDefault(), h.hidden && Ae());
});
h.addEventListener("keydown", (e) => {
  const t = [...h.querySelectorAll(".row")], n = t.indexOf(document.activeElement);
  switch (e.key) {
    case "ArrowDown":
      e.preventDefault(), t[(n + 1) % t.length]?.focus();
      return;
    case "ArrowUp":
      e.preventDefault(), t[(n - 1 + t.length) % t.length]?.focus();
      return;
    case "Home":
      e.preventDefault(), t[0]?.focus();
      return;
    case "End":
      e.preventDefault(), t[t.length - 1]?.focus();
      return;
    case "Escape":
      e.preventDefault(), $(), b.focus();
      return;
    case "Tab":
      $();
      return;
  }
});
document.addEventListener("pointerdown", (e) => {
  h.hidden || e.target === b || h.contains(e.target) || $();
});
const M = document.getElementById("live"), ie = o.switch;
if (ie) {
  const e = o.state === "live" || o.state === "waiting";
  M.setAttribute("aria-pressed", String(e)), M.title = e ? "Show the newest saved version" : "Show the live draft", M.hidden = !1, M.addEventListener("click", () => {
    const t = new URL(ie, location.href);
    t.search = location.search, t.hash = location.hash, location.assign(t.href);
  });
}
const T = document.getElementById("share"), c = document.getElementById("share-pop");
o.share && (T.hidden = !1);
let S = [], te = !0, se = null;
function ne() {
  return se ??= import("./chunks/share-CHXMdTtz.js"), se;
}
function Be() {
  return o.share ? {
    scopes: o.share.scopes,
    shares: S,
    version: o.share.version,
    latest: te
  } : null;
}
function lt(e) {
  const t = e.closest("[data-share]");
  if (t) return `action:${t.dataset.share ?? ""}:${t.dataset.id ?? ""}`;
  const n = e;
  return n.name === "share-version" ? `radio:${n.value}` : null;
}
function dt(e) {
  const [t, n, r] = e.split(":");
  if (t === "radio") {
    c.querySelector(`input[value="${n}"]`)?.focus();
    return;
  }
  if (t !== "action") return;
  const a = [...c.querySelectorAll(`[data-share="${n}"]`)];
  (a.find((i) => i.dataset.id === r) ?? a[0])?.focus();
}
async function j() {
  const e = Be();
  if (!e || c.hidden) return;
  const t = await ne();
  if (c.hidden) return;
  const n = c.ownerDocument.activeElement, r = n && c.contains(n) ? lt(n) : null;
  t.renderPopover(c, e), r && dt(r);
}
function re() {
  c.hidden || (c.hidden = !0, c.replaceChildren(), T.setAttribute("aria-expanded", "false"));
}
async function ut() {
  if (o.share) {
    c.hidden = !1, T.setAttribute("aria-expanded", "true"), await j(), c.querySelector("input, button")?.focus();
    try {
      S = (await (await ne()).listShares(o.share)).shares, await j();
    } catch (e) {
      U(e instanceof Error ? e.message : String(e));
    }
  }
}
T.addEventListener("click", () => {
  c.hidden ? ut() : re();
});
function ft(e) {
  return e instanceof Error ? e.message : String(e);
}
c.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-share]"), n = t?.dataset.share;
  if (!n || !t || !o.share) return;
  const r = await ne(), a = t;
  try {
    if (n === "make") {
      a.disabled = !0;
      const i = await r.makeShare(o.share, te ? 0 : o.share.version);
      S = [...S.filter((d) => d.id !== i.id), i], await j(), c.querySelector('[data-share="copy"]')?.focus();
      return;
    }
    if (n === "copy") {
      const i = Be(), d = i ? r.currentShare(i) : void 0;
      if (!d) return;
      if (await r.copyText(document, d.url)) {
        a.textContent = "Copied";
        return;
      }
      const u = c.querySelector(".link a");
      if (u) {
        const m = document.createRange();
        m.selectNodeContents(u);
        const k = window.getSelection();
        k?.removeAllRanges(), k?.addRange(m);
      }
      return;
    }
    if (n === "revoke") {
      a.disabled = !0;
      const i = t.dataset.id ?? "";
      await r.revokeShare(o.share, i), S = S.filter((d) => d.id !== i), await j();
    }
  } catch (i) {
    a.disabled = !1, U(ft(i));
  }
});
c.addEventListener("change", (e) => {
  const t = e.target;
  t.name === "share-version" && (te = t.value === "latest", j());
});
c.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault(), re(), T.focus();
    return;
  }
  if (e.key !== "Tab") return;
  const t = [...c.querySelectorAll("input, button, a[href]")].filter(
    (a) => !a.disabled
  ), n = t[0], r = t[t.length - 1];
  !n || !r || (e.shiftKey && document.activeElement === n ? (e.preventDefault(), r.focus()) : !e.shiftKey && document.activeElement === r && (e.preventDefault(), n.focus()));
});
document.addEventListener("pointerdown", (e) => {
  c.hidden || e.target === T || c.contains(e.target) || re();
});
window.addEventListener("message", (e) => {
  if (!p.contentWindow || e.source !== p.contentWindow) return;
  const t = e.data;
  if (!s(t) || t.v !== H || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && Qe(n);
      return;
    case "request":
      tt(n);
      return;
    case "event":
      it(n);
      return;
    case "cancel":
      typeof n.id == "string" && R.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", ye);
if (o.reload) {
  const e = new EventSource(o.reload);
  e.onmessage = () => {
    I();
  }, e.addEventListener("files", (t) => {
    X === "waiting" && (X = "live", de(document, me()));
    const n = Ge(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (O || J) {
      l(g("files.changed", { paths: n }));
      return;
    }
    B = !0, E === "done" && I();
  });
}
I();
