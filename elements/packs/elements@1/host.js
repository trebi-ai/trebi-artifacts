import { P as _ } from "./chunks/protocol-Beqd64te.js";
const ye = {
  pdf: "pdf",
  png: "png",
  html: "html",
  md: "md",
  docx: "docx"
}, we = {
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
function ve(e) {
  return e === "canvas" || e === "doc" ? e : "page";
}
function be(e, t, n) {
  return we[ve(e)].filter(
    (r) => t.includes(r.format) && (r.board !== !0 || n !== void 0)
  );
}
function Ee(e) {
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
function Q(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
async function xe(e, t, n) {
  const r = new URL(e.url, location.href);
  r.searchParams.set("format", t.format), t.board === !0 && n !== void 0 && r.searchParams.set("board", n);
  const o = await fetch(r);
  if (!o.ok) {
    const p = (await o.json().catch(() => null))?.error?.message;
    throw new Error(
      typeof p == "string" && p !== "" ? p : `the export answered ${o.status}`
    );
  }
  const i = await o.blob(), f = Q(
    Ee(o.headers.get("content-disposition")) || `export.${ye[t.format] ?? "bin"}`
  ), c = URL.createObjectURL(i), g = document.createElement("a");
  g.href = c, g.download = f, document.body.appendChild(g), g.click(), g.remove(), setTimeout(() => URL.revokeObjectURL(c), 1e3);
}
const ke = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#1FB386" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#1FB386"/></svg>', Y = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#5AAEE8" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#E9EAEE"/></svg>', Le = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#E9A21A" stroke-width="3.2" stroke-dasharray="5 4"/></svg>', Ae = { saved: Y, live: ke, waiting: Le };
function Te(e) {
  return /^data:([^;,]+)/.exec(e)?.[1] ?? "";
}
function Be(e) {
  const t = Ae[e] ?? Y;
  return `data:image/svg+xml,${encodeURIComponent(t.trim())}`;
}
function Pe(e) {
  return e.icon?.startsWith("data:image/") ? { href: e.icon, type: Te(e.icon) } : { href: Be(e.state), type: "image/svg+xml" };
}
function Se(e, t) {
  switch (e) {
    case "live":
      return `Live · ${t}`;
    case "waiting":
      return `Waiting · ${t}`;
    default:
      return t;
  }
}
function Oe(e, t, n) {
  return e !== "saved" ? "Live draft" : t <= 0 ? "" : n <= 0 ? `v${t}` : t >= n ? `v${t} · latest` : `v${t} of ${n}`;
}
function ee(e, t) {
  e.title = Se(t.state, t.title);
  const n = e.getElementById("chip");
  if (n) {
    const o = Oe(t.state, t.n, t.of);
    n.textContent = o, n.hidden = o === "", n.classList.toggle("live", t.state !== "saved");
  }
  const r = e.getElementById("icon");
  if (r) {
    const { href: o, type: i } = Pe(t);
    r.setAttribute("href", o), r.setAttribute("type", i);
  }
}
const K = 64 * 1024 * 1024, q = 1e4;
function s(e) {
  return typeof e == "object" && e !== null;
}
const te = document.getElementById("trebi-host");
if (!te) throw new Error("host.html has no #trebi-host config");
const a = JSON.parse(te.textContent ?? "{}"), ne = document.getElementById("shell"), re = document.getElementById("progress"), W = document.getElementById("banner"), T = document.getElementById("confirm"), Ce = document.getElementById("confirm-text"), je = document.getElementById("confirm-once"), C = document.getElementById("play"), E = document.getElementById("updated"), Ie = document.getElementById("updated-text"), Re = document.getElementById("updated-show"), Ue = document.getElementById("updated-close");
let m = document.getElementById("page");
const P = a.type === "canvas";
P && (C.hidden = !1);
let H = a.state === "live" || a.state === "waiting" ? a.state : "saved";
function oe() {
  return { state: H, title: a.title, n: a.n ?? 0, of: a.of ?? 0, icon: a.icon };
}
if (a.title) {
  const e = document.getElementById("title");
  e && (e.textContent = a.title);
}
ee(document, oe());
const ae = ["allow-scripts"];
a.popups && ae.push("allow-popups", "allow-popups-to-escape-sandbox");
m.setAttribute("sandbox", ae.join(" "));
C.disabled = !0;
function l(e) {
  m.contentWindow?.postMessage(e, "*");
}
function h(e, t) {
  return { v: _, type: "event", name: e, data: t };
}
function d(e, t, n, r) {
  return {
    v: _,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let I = null;
function J(e) {
  W.textContent = e, W.hidden = !1, I !== null && clearTimeout(I), I = setTimeout(() => {
    W.hidden = !0, I = null;
  }, q);
}
function Ne(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
function ie() {
  const e = new URL(a.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), a.reload && e.searchParams.set("live", "1");
  const n = Ne(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let $ = null, D = !1, L = !1;
function _e(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function se() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  l(h("theme", { mode: e ? "dark" : "light" }));
}
let b = "wait", y = null;
function $e(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: q } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: q };
  }
  return { state: e, after: 0 };
}
function j(e) {
  if (b === "done") return;
  const t = $e(b, e);
  b = t.state, (t.after > 0 || b === "done") && (y !== null && clearTimeout(y), y = null), t.after > 0 && (y = setTimeout(() => {
    y = null, j("timeout");
  }, t.after)), b === "done" && (re.hidden = !0, ne.setAttribute("aria-busy", "false"), L && !D && (L = !1, S()));
}
function le(e) {
  const t = $ ?? { x: 0, y: 0 };
  return e ? h("scroll.restore", { x: t.x, y: t.y, anchor: e }) : h("scroll.restore", { x: t.x, y: t.y });
}
function ce() {
  R = null, M = !1, C.disabled = !0, D = !1, L = !1, b = "wait", y !== null && clearTimeout(y), y = null, ne.setAttribute("aria-busy", "true");
}
let x = null;
function S(e) {
  x?.remove(), x = null;
  const t = m.cloneNode(!1);
  t.addEventListener("load", () => {
    j("load"), ($ || e) && l(le(e));
  }), t.src = ie(), m.replaceWith(t), m = t, ce(), re.hidden = !1;
}
function De(e) {
  x?.remove();
  const t = m.cloneNode(!1);
  t.addEventListener("load", () => {
    j("load"), ($ || e) && l(le(e)), x?.remove(), x = null;
  });
  const n = m;
  n.removeAttribute("id"), n.className = "stale", x = n, t.src = ie(), n.after(t), m = t, ce();
}
let R = null, M = !1;
function Me(e) {
  return a.bridge ? (R ??= fetch(a.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: a.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !s(n) || n.type !== "ready")
      throw new Error(de(t.status, n));
    return n;
  }).catch((t) => {
    throw R = null, t;
  }), R) : Promise.reject(new Error("the page has no bridge"));
}
async function Fe(e) {
  j("hello");
  try {
    let t;
    if (a.ready) t = a.ready;
    else if (a.bridge) t = await Me(e);
    else return;
    l(t), se(), P && (M = !0, C.disabled = !1, he());
  } catch (t) {
    J(t instanceof Error ? t.message : String(t));
  }
}
const B = /* @__PURE__ */ new Set();
function de(e, t) {
  const n = s(t) && s(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function ue(e, t, n) {
  const r = s(n) && s(n.error) ? n.error : {}, o = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", i = s(r.details) ? r.details : void 0;
  return d(e, o, de(t, n), i);
}
async function fe(e, t) {
  return Ce.textContent = e, je.textContent = t, T.returnValue = "", T.showModal(), new Promise((n) => {
    T.addEventListener(
      "close",
      () => {
        n(T.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function We(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = s(e.display) ? e.display : {}, o = typeof r.subject == "string" ? r.subject : "", i = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", f = [t, n, o].filter((c) => c !== "");
  return f.length > 0 ? f.join(`
`) : `The page wants to run ${i}.`;
}
async function qe(e, t) {
  const n = typeof t.confirm_id == "string" ? t.confirm_id : "";
  if (n === "") return d(e, "invalid", "The confirm has no id.");
  let r;
  try {
    r = await fetch(`${a.bridge}/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: a.cap, confirm_id: n, decision: "once" })
    });
  } catch {
    return d(e, "unavailable", "The call did not reach the host.");
  }
  const o = await r.json().catch(() => null);
  return r.ok && s(o) && o.type === "response" ? o : r.ok && s(o) && o.decision === "deny" ? d(e, "denied", "The person did not allow this change.") : ue(e, r.status, o);
}
async function He(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const o = await Ve(e);
    B.has(t) || l(o);
    return;
  }
  if (!a.bridge) {
    l(d(t, "not_allowed", "This page has no bridge."));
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
    B.has(t) || l(d(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!B.has(t)) {
    if (n.status === 202) {
      const o = s(r) && s(r.error) ? r.error : {};
      l(
        d(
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
      if (!await fe(We(o), "Allow once")) {
        l(d(t, "denied", "The person did not allow this change."));
        return;
      }
      const f = await qe(t, o);
      B.has(t) || l(f);
      return;
    }
    if (n.ok && s(r) && r.type === "response") {
      l(r);
      return;
    }
    l(ue(t, n.status, r));
  }
}
function ze(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function Je(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
const A = [];
function Ge(e) {
  for (; A.length > 0 && e - (A[0] ?? e) >= 6e4; ) A.shift();
  const t = A.length < 3;
  return A.push(e), t;
}
async function Ve(e) {
  const t = e.id;
  if (e.method !== "save") return d(t, "invalid", `downloads has no method ${e.method}`);
  const n = s(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", o = typeof n.mime == "string" ? n.mime : "application/octet-stream", i = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (i === null)
    return d(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (ze(i) > K)
    return d(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: K
    });
  if (!(Ge(Date.now()) || await fe("This page saves many files. Allow it to save another?", "Allow"))) return d(t, "denied", "The person did not allow the download.");
  let c;
  try {
    c = Je(i);
  } catch {
    return d(t, "invalid", "content_base64 is not valid");
  }
  const g = Q(r), F = URL.createObjectURL(new Blob([c.buffer], { type: o })), p = document.createElement("a");
  return p.href = F, p.download = g, document.body.appendChild(p), p.click(), p.remove(), setTimeout(() => URL.revokeObjectURL(F), 1e3), { v: _, type: "response", id: t, result: { name: g, bytes: c.length } };
}
function me(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function N() {
  return new URL(location.href).searchParams.get("board");
}
let w;
function Z(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function he() {
  if (!M) return;
  const e = N();
  me(e) ? (w = e, l(h("canvas.play", { board: e }))) : (w = void 0, l(h("canvas.stop")));
}
function Xe(e) {
  switch (e.name) {
    case "page.ready":
      j("ready");
      return;
    case "page.error": {
      const t = s(e.data) ? e.data : {};
      typeof t.message == "string" && J(t.message);
      return;
    }
    case "canvas.open": {
      const t = s(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = N();
      w = me(t) ? t : void 0, P && w !== void 0 && n !== t && Z(t, n !== null);
      return;
    }
    case "canvas.close":
      w = void 0, P && N() !== null && Z(null, !1);
      return;
    case "page.scroll": {
      const t = s(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && ($ = {
        x: t.x,
        y: t.y,
        ...s(t.anchor) ? { anchor: t.anchor } : {}
      });
      return;
    }
    case "page.live": {
      if (!s(e.data) || e.data.patch !== !0) return;
      D = !0, L && (L = !1, S());
      return;
    }
    case "page.patched": {
      const t = s(e.data) ? e.data : {}, n = Array.isArray(t.changes) ? t.changes : [];
      Ke(n, typeof t.board == "string" ? t.board : void 0);
      return;
    }
    case "page.remount": {
      const t = s(e.data) ? e.data : {};
      De(s(t.anchor) ? t.anchor : void 0);
      return;
    }
  }
}
let k = null, U = [], z, pe = 0;
function Ke(e, t) {
  const n = t === void 0 ? e : e.filter((i) => i.kind === "board"), r = [...new Set(n.map((i) => i.label).filter((i) => i !== ""))];
  if (r.length === 0) return;
  const o = r.slice(0, 2).join(", ");
  Ie.textContent = r.length > 2 ? `Updated · ${o} +${r.length - 2}` : `Updated · ${o}`, U = e.map((i) => i.target).filter((i) => i !== ""), z = t, pe = 0, E.hidden = !1, G();
}
function G() {
  k !== null && clearTimeout(k), k = setTimeout(X, 8e3);
}
function V() {
  k !== null && (clearTimeout(k), k = null);
}
function X() {
  V(), E.hidden = !0;
}
E.addEventListener("pointerenter", V);
E.addEventListener("pointerleave", G);
E.addEventListener("focusin", V);
E.addEventListener("focusout", G);
Re.addEventListener("click", () => {
  z !== void 0 ? l(h("live.jump", { board: z })) : U.length > 0 && l(h("live.jump", { target: U[pe++ % U.length] }));
});
Ue.addEventListener("click", X);
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !E.hidden && X();
});
C.addEventListener("click", () => {
  M && l(h("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || T.open || N() === null || (w = void 0, l(h("canvas.stop")));
});
window.addEventListener("popstate", he);
const v = document.getElementById("export"), u = document.getElementById("export-menu");
a.export && a.export.formats.length > 0 && (v.hidden = !1);
function O() {
  u.hidden || (u.hidden = !0, u.replaceChildren(), v.setAttribute("aria-expanded", "false"));
}
async function Ze(e, t, n, r) {
  if (n.getAttribute("aria-busy") !== "true") {
    n.setAttribute("aria-busy", "true"), r.hidden = !1;
    try {
      await xe(e, t, w), O(), v.focus();
    } catch (o) {
      J(o instanceof Error ? o.message : String(o));
    } finally {
      n.removeAttribute("aria-busy"), r.hidden = !0;
    }
  }
}
function ge() {
  const e = a.export;
  if (!e) return;
  const t = be(a.type, e.formats, w);
  t.length !== 0 && (u.replaceChildren(
    ...t.map((n) => {
      const r = document.createElement("button");
      r.type = "button", r.className = "row", r.setAttribute("role", "menuitem");
      const o = document.createElement("span"), i = document.createElement("span");
      i.className = "label", i.textContent = n.label;
      const f = document.createElement("small");
      f.textContent = n.detail, o.append(i, f);
      const c = document.createElement("span");
      return c.className = "busy", c.hidden = !0, c.setAttribute("aria-hidden", "true"), r.append(o, c), r.addEventListener("click", () => {
        Ze(e, n, r, c);
      }), r;
    })
  ), u.hidden = !1, v.setAttribute("aria-expanded", "true"), u.querySelector(".row")?.focus());
}
v.addEventListener("click", () => {
  u.hidden ? ge() : O();
});
v.addEventListener("keydown", (e) => {
  e.key === "ArrowDown" && (e.preventDefault(), u.hidden && ge());
});
u.addEventListener("keydown", (e) => {
  const t = [...u.querySelectorAll(".row")], n = t.indexOf(document.activeElement);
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
      e.preventDefault(), O(), v.focus();
      return;
    case "Tab":
      O();
      return;
  }
});
document.addEventListener("pointerdown", (e) => {
  u.hidden || e.target === v || u.contains(e.target) || O();
});
window.addEventListener("message", (e) => {
  if (!m.contentWindow || e.source !== m.contentWindow) return;
  const t = e.data;
  if (!s(t) || t.v !== _ || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && Fe(n);
      return;
    case "request":
      He(n);
      return;
    case "event":
      Xe(n);
      return;
    case "cancel":
      typeof n.id == "string" && B.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", se);
if (a.reload) {
  const e = new EventSource(a.reload);
  e.onmessage = () => {
    S();
  }, e.addEventListener("files", (t) => {
    H === "waiting" && (H = "live", ee(document, oe()));
    const n = _e(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (P || D) {
      l(h("files.changed", { paths: n }));
      return;
    }
    L = !0, b === "done" && S();
  });
}
S();
