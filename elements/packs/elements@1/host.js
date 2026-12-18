import { P as O } from "./chunks/protocol-Beqd64te.js";
const M = 64 * 1024 * 1024, P = 1e4;
function a(e) {
  return typeof e == "object" && e !== null;
}
const C = document.getElementById("trebi-host");
if (!C) throw new Error("host.html has no #trebi-host config");
const s = JSON.parse(C.textContent ?? "{}"), N = document.getElementById("shell"), U = document.getElementById("progress"), x = document.getElementById("banner"), b = document.getElementById("confirm"), V = document.getElementById("confirm-text"), X = document.getElementById("confirm-once"), p = document.getElementById("play");
let u = document.getElementById("page");
const T = s.type === "canvas";
T && (p.hidden = !1);
if (s.title) {
  document.title = s.title;
  const e = document.getElementById("title");
  e && (e.textContent = s.title);
}
const W = ["allow-scripts"];
s.popups && W.push("allow-popups", "allow-popups-to-escape-sandbox");
u.setAttribute("sandbox", W.join(" "));
p.disabled = !0;
function i(e) {
  u.contentWindow?.postMessage(e, "*");
}
function f(e, t) {
  return { v: O, type: "event", name: e, data: t };
}
function c(e, t, n, r) {
  return {
    v: O,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let k = null;
function q(e) {
  x.textContent = e, x.hidden = !1, k !== null && clearTimeout(k), k = setTimeout(() => {
    x.hidden = !0, k = null;
  }, P);
}
function Z(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
function G() {
  const e = new URL(s.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), s.reload && e.searchParams.set("live", "1");
  const n = Z(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let j = null;
function K(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function $() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  i(f("theme", { mode: e ? "dark" : "light" }));
}
let h = "wait", d = null;
function Q(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: P } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: P };
  }
  return { state: e, after: 0 };
}
function _(e) {
  if (h === "done") return;
  const t = Q(h, e);
  h = t.state, (t.after > 0 || h === "done") && (d !== null && clearTimeout(d), d = null), t.after > 0 && (d = setTimeout(() => {
    d = null, _("timeout");
  }, t.after)), h === "done" && (U.hidden = !0, N.setAttribute("aria-busy", "false"));
}
function B() {
  const e = u.cloneNode(!1);
  e.addEventListener("load", () => {
    _("load"), j && i(f("scroll.restore", j));
  }), e.src = G(), u.replaceWith(e), u = e, h = "wait", d !== null && clearTimeout(d), d = null, U.hidden = !1, N.setAttribute("aria-busy", "true");
}
let E = null, S = !1;
function Y(e) {
  return s.bridge ? (E ??= fetch(s.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: s.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !a(n) || n.type !== "ready")
      throw new Error(J(t.status, n));
    return n;
  }).catch((t) => {
    throw E = null, t;
  }), E) : Promise.reject(new Error("the page has no bridge"));
}
async function ee(e) {
  _("hello");
  try {
    let t;
    if (s.ready) t = s.ready;
    else if (s.bridge) t = await Y(e);
    else return;
    i(t), $(), T && (S = !0, p.disabled = !1, H());
  } catch (t) {
    q(t instanceof Error ? t.message : String(t));
  }
}
const v = /* @__PURE__ */ new Set();
function J(e, t) {
  const n = a(t) && a(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function z(e, t, n) {
  const r = a(n) && a(n.error) ? n.error : {}, o = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", l = a(r.details) ? r.details : void 0;
  return c(e, o, J(t, n), l);
}
async function D(e, t) {
  return V.textContent = e, X.textContent = t, b.returnValue = "", b.showModal(), new Promise((n) => {
    b.addEventListener(
      "close",
      () => {
        n(b.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function te(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = a(e.display) ? e.display : {}, o = typeof r.subject == "string" ? r.subject : "", l = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", m = [t, n, o].filter((y) => y !== "");
  return m.length > 0 ? m.join(`
`) : `The page wants to run ${l}.`;
}
async function ne(e, t) {
  const n = typeof t.confirm_id == "string" ? t.confirm_id : "";
  if (n === "") return c(e, "invalid", "The confirm has no id.");
  let r;
  try {
    r = await fetch(`${s.bridge}/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: s.cap, confirm_id: n, decision: "once" })
    });
  } catch {
    return c(e, "unavailable", "The call did not reach the host.");
  }
  const o = await r.json().catch(() => null);
  return r.ok && a(o) && o.type === "response" ? o : r.ok && a(o) && o.decision === "deny" ? c(e, "denied", "The person did not allow this change.") : z(e, r.status, o);
}
async function re(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const o = await ce(e);
    v.has(t) || i(o);
    return;
  }
  if (!s.bridge) {
    i(c(t, "not_allowed", "This page has no bridge."));
    return;
  }
  let n;
  try {
    n = await fetch(s.bridge, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cap: s.cap, request: e })
    });
  } catch {
    v.has(t) || i(c(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!v.has(t)) {
    if (n.status === 202) {
      const o = a(r) && a(r.error) ? r.error : {};
      i(
        c(
          t,
          "held",
          typeof o.message == "string" && o.message !== "" ? o.message : "The call is held.",
          a(r) ? r : void 0
        )
      );
      return;
    }
    if (n.status === 409 && a(r) && a(r.error) && r.error.code === "confirm_required") {
      const o = a(r.error.details) ? r.error.details : {};
      if (!await D(te(o), "Allow once")) {
        i(c(t, "denied", "The person did not allow this change."));
        return;
      }
      const m = await ne(t, o);
      v.has(t) || i(m);
      return;
    }
    if (n.ok && a(r) && r.type === "response") {
      i(r);
      return;
    }
    i(z(t, n.status, r));
  }
}
function oe(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function ae(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
function se(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
const w = [];
function ie(e) {
  for (; w.length > 0 && e - (w[0] ?? e) >= 6e4; ) w.shift();
  const t = w.length < 3;
  return w.push(e), t;
}
async function ce(e) {
  const t = e.id;
  if (e.method !== "save") return c(t, "invalid", `downloads has no method ${e.method}`);
  const n = a(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", o = typeof n.mime == "string" ? n.mime : "application/octet-stream", l = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (l === null)
    return c(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (oe(l) > M)
    return c(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: M
    });
  if (!(ie(Date.now()) || await D("This page saves many files. Allow it to save another?", "Allow"))) return c(t, "denied", "The person did not allow the download.");
  let y;
  try {
    y = ae(l);
  } catch {
    return c(t, "invalid", "content_base64 is not valid");
  }
  const A = se(r), I = URL.createObjectURL(new Blob([y.buffer], { type: o })), g = document.createElement("a");
  return g.href = I, g.download = A, document.body.appendChild(g), g.click(), g.remove(), setTimeout(() => URL.revokeObjectURL(I), 1e3), { v: O, type: "response", id: t, result: { name: A, bytes: y.length } };
}
function F(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function L() {
  return new URL(location.href).searchParams.get("board");
}
function R(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function H() {
  if (!S) return;
  const e = L();
  F(e) ? i(f("canvas.play", { board: e })) : i(f("canvas.stop"));
}
function le(e) {
  switch (e.name) {
    case "page.ready":
      _("ready");
      return;
    case "page.error": {
      const t = a(e.data) ? e.data : {};
      typeof t.message == "string" && q(t.message);
      return;
    }
    case "canvas.open": {
      const t = a(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = L();
      T && F(t) && n !== t && R(t, n !== null);
      return;
    }
    case "canvas.close":
      T && L() !== null && R(null, !1);
      return;
    case "page.scroll": {
      const t = a(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && (j = { x: t.x, y: t.y });
      return;
    }
  }
}
p.addEventListener("click", () => {
  S && i(f("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || b.open || L() === null || i(f("canvas.stop"));
});
window.addEventListener("popstate", H);
window.addEventListener("message", (e) => {
  if (!u.contentWindow || e.source !== u.contentWindow) return;
  const t = e.data;
  if (!a(t) || t.v !== O || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && ee(n);
      return;
    case "request":
      re(n);
      return;
    case "event":
      le(n);
      return;
    case "cancel":
      typeof n.id == "string" && v.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", $);
if (s.reload) {
  const e = new EventSource(s.reload);
  e.onmessage = () => {
    E = null, S = !1, p.disabled = !0, B();
  }, e.addEventListener("files", (t) => {
    const n = K(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (T) {
      i(f("files.changed", { paths: n }));
      return;
    }
    E = null, S = !1, p.disabled = !0, B();
  });
}
B();
