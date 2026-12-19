import { P as W } from "./chunks/protocol-Beqd64te.js";
const Se = {
  pdf: "pdf",
  png: "png",
  html: "html",
  md: "md",
  docx: "docx"
}, Te = {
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
function Be(e) {
  return e === "canvas" || e === "doc" ? e : "page";
}
function Pe(e, t, n) {
  return Te[Be(e)].filter(
    (r) => t.includes(r.format) && (r.board !== !0 || n !== void 0)
  );
}
function Ce(e) {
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
function ie(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
async function Oe(e, t, n) {
  const r = new URL(e.url, location.href);
  r.searchParams.set("format", t.format), t.board === !0 && n !== void 0 && r.searchParams.set("board", n);
  const a = await fetch(r);
  if (!a.ok) {
    const y = (await a.json().catch(() => null))?.error?.message;
    throw new Error(
      typeof y == "string" && y !== "" ? y : `the export answered ${a.status}`
    );
  }
  const i = await a.blob(), d = ie(
    Ce(a.headers.get("content-disposition")) || `export.${Se[t.format] ?? "bin"}`
  ), u = URL.createObjectURL(i), m = document.createElement("a");
  m.href = u, m.download = d, document.body.appendChild(m), m.click(), m.remove(), setTimeout(() => URL.revokeObjectURL(u), 1e3);
}
const Re = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#1FB386" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#1FB386"/></svg>', se = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#5AAEE8" stroke-width="3.2"/><circle cx="16" cy="16" r="3.6" fill="#E9EAEE"/></svg>', Ie = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x=".5" y=".5" width="31" height="31" rx="6.5" fill="#1B1C21" stroke="#3A3D45"/><circle cx="16" cy="16" r="9" fill="none" stroke="#E9A21A" stroke-width="3.2" stroke-dasharray="5 4"/></svg>', $e = { saved: se, live: Re, waiting: Ie };
function je(e) {
  return /^data:([^;,]+)/.exec(e)?.[1] ?? "";
}
function De(e) {
  const t = $e[e] ?? se;
  return `data:image/svg+xml,${encodeURIComponent(t.trim())}`;
}
function Ne(e) {
  return e.icon?.startsWith("data:image/") ? { href: e.icon, type: je(e.icon) } : { href: De(e.state), type: "image/svg+xml" };
}
function Ue(e, t) {
  switch (e) {
    case "live":
      return `Live · ${t}`;
    case "waiting":
      return `Waiting · ${t}`;
    default:
      return t;
  }
}
function _e(e, t, n) {
  return e !== "saved" ? "Live draft" : t <= 0 ? "" : n <= 0 ? `v${t}` : t >= n ? `v${t} · latest` : `v${t} of ${n}`;
}
function ce(e, t) {
  e.title = Ue(t.state, t.title);
  const n = e.getElementById("chip");
  if (n) {
    const a = _e(t.state, t.n, t.of);
    n.textContent = a, n.hidden = a === "", n.classList.toggle("live", t.state !== "saved");
  }
  const r = e.getElementById("icon");
  if (r) {
    const { href: a, type: i } = Ne(t);
    r.setAttribute("href", a), r.setAttribute("type", i);
  }
}
const re = 64 * 1024 * 1024, G = 1e4;
function s(e) {
  return typeof e == "object" && e !== null;
}
const le = document.getElementById("trebi-host");
if (!le) throw new Error("host.html has no #trebi-host config");
const o = JSON.parse(le.textContent ?? "{}"), de = document.getElementById("shell"), ue = document.getElementById("progress"), K = document.getElementById("banner"), C = document.getElementById("confirm"), Me = document.getElementById("confirm-text"), qe = document.getElementById("confirm-once"), D = document.getElementById("play"), x = document.getElementById("updated"), Fe = document.getElementById("updated-text"), We = document.getElementById("updated-show"), He = document.getElementById("updated-close");
let p = document.getElementById("page");
const R = o.type === "canvas";
R && (D.hidden = !1);
let V = o.state === "live" || o.state === "waiting" ? o.state : "saved";
function fe() {
  return { state: V, title: o.title, n: o.n ?? 0, of: o.of ?? 0, icon: o.icon };
}
if (o.title) {
  const e = document.getElementById("title");
  e && (e.textContent = o.title);
}
ce(document, fe());
const he = ["allow-scripts"];
o.popups && he.push("allow-popups", "allow-popups-to-escape-sandbox");
p.setAttribute("sandbox", he.join(" "));
D.disabled = !0;
function l(e) {
  p.contentWindow?.postMessage(e, "*");
}
function g(e, t) {
  return { v: W, type: "event", name: e, data: t };
}
function f(e, t, n, r) {
  return {
    v: W,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let _ = null;
function N(e) {
  K.textContent = e, K.hidden = !1, _ !== null && clearTimeout(_), _ = setTimeout(() => {
    K.hidden = !0, _ = null;
  }, G);
}
function ze(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
function me() {
  const e = new URL(o.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), o.reload && e.searchParams.set("live", "1");
  const n = ze(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let H = null, z = !1, T = !1;
function Je(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function pe() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  l(g("theme", { mode: e ? "dark" : "light" }));
}
let E = "wait", v = null;
function Ke(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: G } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: G };
  }
  return { state: e, after: 0 };
}
function U(e) {
  if (E === "done") return;
  const t = Ke(E, e);
  E = t.state, (t.after > 0 || E === "done") && (v !== null && clearTimeout(v), v = null), t.after > 0 && (v = setTimeout(() => {
    v = null, U("timeout");
  }, t.after)), E === "done" && (ue.hidden = !0, de.setAttribute("aria-busy", "false"), T && !z && (T = !1, I()));
}
function ge(e) {
  const t = H ?? { x: 0, y: 0 };
  return e ? g("scroll.restore", { x: t.x, y: t.y, anchor: e }) : g("scroll.restore", { x: t.x, y: t.y });
}
function ye() {
  M = null, J = !1, D.disabled = !0, z = !1, T = !1, E = "wait", v !== null && clearTimeout(v), v = null, de.setAttribute("aria-busy", "true");
}
let L = null;
function I(e) {
  L?.remove(), L = null;
  const t = p.cloneNode(!1);
  t.addEventListener("load", () => {
    U("load"), (H || e) && l(ge(e));
  }), t.src = me(), p.replaceWith(t), p = t, ye(), ue.hidden = !1;
}
function Ge(e) {
  L?.remove();
  const t = p.cloneNode(!1);
  t.addEventListener("load", () => {
    U("load"), (H || e) && l(ge(e)), L?.remove(), L = null;
  });
  const n = p;
  n.removeAttribute("id"), n.className = "stale", L = n, t.src = me(), n.after(t), p = t, ye();
}
let M = null, J = !1;
function Ve(e) {
  return o.bridge ? (M ??= fetch(o.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: o.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !s(n) || n.type !== "ready")
      throw new Error(ve(t.status, n));
    return n;
  }).catch((t) => {
    throw M = null, t;
  }), M) : Promise.reject(new Error("the page has no bridge"));
}
async function Xe(e) {
  U("hello");
  try {
    let t;
    if (o.ready) t = o.ready;
    else if (o.bridge) t = await Ve(e);
    else return;
    l(t), pe(), R && (J = !0, D.disabled = !1, xe());
  } catch (t) {
    N(t instanceof Error ? t.message : String(t));
  }
}
const O = /* @__PURE__ */ new Set();
function ve(e, t) {
  const n = s(t) && s(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function we(e, t, n) {
  const r = s(n) && s(n.error) ? n.error : {}, a = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", i = s(r.details) ? r.details : void 0;
  return f(e, a, ve(t, n), i);
}
async function be(e, t) {
  return Me.textContent = e, qe.textContent = t, C.returnValue = "", C.showModal(), new Promise((n) => {
    C.addEventListener(
      "close",
      () => {
        n(C.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function Ze(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = s(e.display) ? e.display : {}, a = typeof r.subject == "string" ? r.subject : "", i = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", d = [t, n, a].filter((u) => u !== "");
  return d.length > 0 ? d.join(`
`) : `The page wants to run ${i}.`;
}
async function Qe(e, t) {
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
  return r.ok && s(a) && a.type === "response" ? a : r.ok && s(a) && a.decision === "deny" ? f(e, "denied", "The person did not allow this change.") : we(e, r.status, a);
}
async function Ye(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const a = await rt(e);
    O.has(t) || l(a);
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
    O.has(t) || l(f(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!O.has(t)) {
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
      if (!await be(Ze(a), "Allow once")) {
        l(f(t, "denied", "The person did not allow this change."));
        return;
      }
      const d = await Qe(t, a);
      O.has(t) || l(d);
      return;
    }
    if (n.ok && s(r) && r.type === "response") {
      l(r);
      return;
    }
    l(we(t, n.status, r));
  }
}
function et(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function tt(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
const P = [];
function nt(e) {
  for (; P.length > 0 && e - (P[0] ?? e) >= 6e4; ) P.shift();
  const t = P.length < 3;
  return P.push(e), t;
}
async function rt(e) {
  const t = e.id;
  if (e.method !== "save") return f(t, "invalid", `downloads has no method ${e.method}`);
  const n = s(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", a = typeof n.mime == "string" ? n.mime : "application/octet-stream", i = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (i === null)
    return f(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (et(i) > re)
    return f(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: re
    });
  if (!(nt(Date.now()) || await be("This page saves many files. Allow it to save another?", "Allow"))) return f(t, "denied", "The person did not allow the download.");
  let u;
  try {
    u = tt(i);
  } catch {
    return f(t, "invalid", "content_base64 is not valid");
  }
  const m = ie(r), k = URL.createObjectURL(new Blob([u.buffer], { type: a })), y = document.createElement("a");
  return y.href = k, y.download = m, document.body.appendChild(y), y.click(), y.remove(), setTimeout(() => URL.revokeObjectURL(k), 1e3), { v: W, type: "response", id: t, result: { name: m, bytes: u.length } };
}
function Ee(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function F() {
  return new URL(location.href).searchParams.get("board");
}
let w;
function ae(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function xe() {
  if (!J) return;
  const e = F();
  Ee(e) ? (w = e, l(g("canvas.play", { board: e }))) : (w = void 0, l(g("canvas.stop")));
}
function at(e) {
  switch (e.name) {
    case "page.ready":
      U("ready");
      return;
    case "page.error": {
      const t = s(e.data) ? e.data : {};
      typeof t.message == "string" && N(t.message);
      return;
    }
    case "canvas.open": {
      const t = s(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = F();
      w = Ee(t) ? t : void 0, R && w !== void 0 && n !== t && ae(t, n !== null);
      return;
    }
    case "canvas.close":
      w = void 0, R && F() !== null && ae(null, !1);
      return;
    case "canvas.link": {
      const t = s(e.data) ? e.data : {};
      typeof t.href == "string" && /^https?:/i.test(t.href) && window.open(t.href, "_blank", "noopener");
      return;
    }
    case "page.scroll": {
      const t = s(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && (H = {
        x: t.x,
        y: t.y,
        ...s(t.anchor) ? { anchor: t.anchor } : {}
      });
      return;
    }
    case "page.live": {
      if (!s(e.data) || e.data.patch !== !0) return;
      z = !0, T && (T = !1, I());
      return;
    }
    case "page.patched": {
      const t = s(e.data) ? e.data : {}, n = Array.isArray(t.changes) ? t.changes : [];
      ot(n, typeof t.board == "string" ? t.board : void 0);
      return;
    }
    case "page.remount": {
      const t = s(e.data) ? e.data : {};
      Ge(s(t.anchor) ? t.anchor : void 0);
      return;
    }
  }
}
let S = null, q = [], X, ke = 0;
function ot(e, t) {
  const n = t === void 0 ? e : e.filter((i) => i.kind === "board"), r = [...new Set(n.map((i) => i.label).filter((i) => i !== ""))];
  if (r.length === 0) return;
  const a = r.slice(0, 2).join(", ");
  Fe.textContent = r.length > 2 ? `Updated · ${a} +${r.length - 2}` : `Updated · ${a}`, q = e.map((i) => i.target).filter((i) => i !== ""), X = t, ke = 0, x.hidden = !1, Z();
}
function Z() {
  S !== null && clearTimeout(S), S = setTimeout(Y, 8e3);
}
function Q() {
  S !== null && (clearTimeout(S), S = null);
}
function Y() {
  Q(), x.hidden = !0;
}
x.addEventListener("pointerenter", Q);
x.addEventListener("pointerleave", Z);
x.addEventListener("focusin", Q);
x.addEventListener("focusout", Z);
We.addEventListener("click", () => {
  X !== void 0 ? l(g("live.jump", { board: X })) : q.length > 0 && l(g("live.jump", { target: q[ke++ % q.length] }));
});
He.addEventListener("click", Y);
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !x.hidden && Y();
});
D.addEventListener("click", () => {
  J && l(g("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || C.open || F() === null || (w = void 0, l(g("canvas.stop")));
});
window.addEventListener("popstate", xe);
const b = document.getElementById("export"), h = document.getElementById("export-menu");
o.export && o.export.formats.length > 0 && (b.hidden = !1);
function $() {
  h.hidden || (h.hidden = !0, h.replaceChildren(), b.setAttribute("aria-expanded", "false"));
}
async function it(e, t, n, r) {
  if (n.getAttribute("aria-busy") !== "true") {
    n.setAttribute("aria-busy", "true"), r.hidden = !1;
    try {
      await Oe(e, t, w), $(), b.focus();
    } catch (a) {
      N(a instanceof Error ? a.message : String(a));
    } finally {
      n.removeAttribute("aria-busy"), r.hidden = !0;
    }
  }
}
function Le() {
  const e = o.export;
  if (!e) return;
  const t = Pe(o.type, e.formats, w);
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
        it(e, n, r, u);
      }), r;
    })
  ), h.hidden = !1, b.setAttribute("aria-expanded", "true"), h.querySelector(".row")?.focus());
}
b.addEventListener("click", () => {
  h.hidden ? Le() : $();
});
b.addEventListener("keydown", (e) => {
  e.key === "ArrowDown" && (e.preventDefault(), h.hidden && Le());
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
const B = document.getElementById("share"), c = document.getElementById("share-pop");
o.share && (B.hidden = !1);
let A = [], ee = !0, oe = null;
function te() {
  return oe ??= import("./chunks/share-CHXMdTtz.js"), oe;
}
function Ae() {
  return o.share ? {
    scopes: o.share.scopes,
    shares: A,
    version: o.share.version,
    latest: ee
  } : null;
}
function st(e) {
  const t = e.closest("[data-share]");
  if (t) return `action:${t.dataset.share ?? ""}:${t.dataset.id ?? ""}`;
  const n = e;
  return n.name === "share-version" ? `radio:${n.value}` : null;
}
function ct(e) {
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
  const e = Ae();
  if (!e || c.hidden) return;
  const t = await te();
  if (c.hidden) return;
  const n = c.ownerDocument.activeElement, r = n && c.contains(n) ? st(n) : null;
  t.renderPopover(c, e), r && ct(r);
}
function ne() {
  c.hidden || (c.hidden = !0, c.replaceChildren(), B.setAttribute("aria-expanded", "false"));
}
async function lt() {
  if (o.share) {
    c.hidden = !1, B.setAttribute("aria-expanded", "true"), await j(), c.querySelector("input, button")?.focus();
    try {
      A = (await (await te()).listShares(o.share)).shares, await j();
    } catch (e) {
      N(e instanceof Error ? e.message : String(e));
    }
  }
}
B.addEventListener("click", () => {
  c.hidden ? lt() : ne();
});
function dt(e) {
  return e instanceof Error ? e.message : String(e);
}
c.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-share]"), n = t?.dataset.share;
  if (!n || !t || !o.share) return;
  const r = await te(), a = t;
  try {
    if (n === "make") {
      a.disabled = !0;
      const i = await r.makeShare(o.share, ee ? 0 : o.share.version);
      A = [...A.filter((d) => d.id !== i.id), i], await j(), c.querySelector('[data-share="copy"]')?.focus();
      return;
    }
    if (n === "copy") {
      const i = Ae(), d = i ? r.currentShare(i) : void 0;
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
      await r.revokeShare(o.share, i), A = A.filter((d) => d.id !== i), await j();
    }
  } catch (i) {
    a.disabled = !1, N(dt(i));
  }
});
c.addEventListener("change", (e) => {
  const t = e.target;
  t.name === "share-version" && (ee = t.value === "latest", j());
});
c.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault(), ne(), B.focus();
    return;
  }
  if (e.key !== "Tab") return;
  const t = [...c.querySelectorAll("input, button, a[href]")].filter(
    (a) => !a.disabled
  ), n = t[0], r = t[t.length - 1];
  !n || !r || (e.shiftKey && document.activeElement === n ? (e.preventDefault(), r.focus()) : !e.shiftKey && document.activeElement === r && (e.preventDefault(), n.focus()));
});
document.addEventListener("pointerdown", (e) => {
  c.hidden || e.target === B || c.contains(e.target) || ne();
});
window.addEventListener("message", (e) => {
  if (!p.contentWindow || e.source !== p.contentWindow) return;
  const t = e.data;
  if (!s(t) || t.v !== W || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && Xe(n);
      return;
    case "request":
      Ye(n);
      return;
    case "event":
      at(n);
      return;
    case "cancel":
      typeof n.id == "string" && O.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pe);
if (o.reload) {
  const e = new EventSource(o.reload);
  e.onmessage = () => {
    I();
  }, e.addEventListener("files", (t) => {
    V === "waiting" && (V = "live", ce(document, fe()));
    const n = Je(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (R || z) {
      l(g("files.changed", { paths: n }));
      return;
    }
    T = !0, E === "done" && I();
  });
}
I();
