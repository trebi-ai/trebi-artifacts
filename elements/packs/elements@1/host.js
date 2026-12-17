import { P as O } from "./chunks/protocol-Beqd64te.js";
const A = 64 * 1024 * 1024, j = 1e4;
function a(e) {
  return typeof e == "object" && e !== null;
}
const M = document.getElementById("trebi-host");
if (!M) throw new Error("host.html has no #trebi-host config");
const s = JSON.parse(M.textContent ?? "{}"), R = document.getElementById("shell"), C = document.getElementById("progress"), B = document.getElementById("banner"), g = document.getElementById("confirm"), H = document.getElementById("confirm-text"), V = document.getElementById("confirm-once"), v = document.getElementById("play");
let u = document.getElementById("page");
const k = s.type === "canvas";
k && (v.hidden = !1);
if (s.title) {
  document.title = s.title;
  const e = document.getElementById("title");
  e && (e.textContent = s.title);
}
const U = ["allow-scripts"];
s.popups && U.push("allow-popups", "allow-popups-to-escape-sandbox");
u.setAttribute("sandbox", U.join(" "));
v.disabled = !0;
function i(e) {
  u.contentWindow?.postMessage(e, "*");
}
function b(e, t) {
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
let E = null;
function W(e) {
  B.textContent = e, B.hidden = !1, E !== null && clearTimeout(E), E = setTimeout(() => {
    B.hidden = !0, E = null;
  }, j);
}
function X(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
function Z() {
  const e = new URL(s.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light");
  const n = X(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
function N() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  i(b("theme", { mode: e ? "dark" : "light" }));
}
let f = "wait", d = null;
function G(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: j } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: j };
  }
  return { state: e, after: 0 };
}
function S(e) {
  if (f === "done") return;
  const t = G(f, e);
  f = t.state, (t.after > 0 || f === "done") && (d !== null && clearTimeout(d), d = null), t.after > 0 && (d = setTimeout(() => {
    d = null, S("timeout");
  }, t.after)), f === "done" && (C.hidden = !0, R.setAttribute("aria-busy", "false"));
}
function q() {
  const e = u.cloneNode(!1);
  e.addEventListener("load", () => S("load")), e.src = Z(), u.replaceWith(e), u = e, f = "wait", d !== null && clearTimeout(d), d = null, C.hidden = !1, R.setAttribute("aria-busy", "true");
}
let T = null, _ = !1;
function K(e) {
  return s.bridge ? (T ??= fetch(s.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: s.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !a(n) || n.type !== "ready")
      throw new Error($(t.status, n));
    return n;
  }).catch((t) => {
    throw T = null, t;
  }), T) : Promise.reject(new Error("the page has no bridge"));
}
async function Q(e) {
  S("hello");
  try {
    let t;
    if (s.ready) t = s.ready;
    else if (s.bridge) t = await K(e);
    else return;
    i(t), N(), k && (_ = !0, v.disabled = !1, F());
  } catch (t) {
    W(t instanceof Error ? t.message : String(t));
  }
}
const w = /* @__PURE__ */ new Set();
function $(e, t) {
  const n = a(t) && a(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function J(e, t, n) {
  const r = a(n) && a(n.error) ? n.error : {}, o = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", l = a(r.details) ? r.details : void 0;
  return c(e, o, $(t, n), l);
}
async function z(e, t) {
  return H.textContent = e, V.textContent = t, g.returnValue = "", g.showModal(), new Promise((n) => {
    g.addEventListener(
      "close",
      () => {
        n(g.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function Y(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = a(e.display) ? e.display : {}, o = typeof r.subject == "string" ? r.subject : "", l = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", h = [t, n, o].filter((m) => m !== "");
  return h.length > 0 ? h.join(`
`) : `The page wants to run ${l}.`;
}
async function ee(e, t) {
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
  return r.ok && a(o) && o.type === "response" ? o : r.ok && a(o) && o.decision === "deny" ? c(e, "denied", "The person did not allow this change.") : J(e, r.status, o);
}
async function te(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const o = await se(e);
    w.has(t) || i(o);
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
    w.has(t) || i(c(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!w.has(t)) {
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
      if (!await z(Y(o), "Allow once")) {
        i(c(t, "denied", "The person did not allow this change."));
        return;
      }
      const h = await ee(t, o);
      w.has(t) || i(h);
      return;
    }
    if (n.ok && a(r) && r.type === "response") {
      i(r);
      return;
    }
    i(J(t, n.status, r));
  }
}
function ne(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function re(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
function oe(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
const y = [];
function ae(e) {
  for (; y.length > 0 && e - (y[0] ?? e) >= 6e4; ) y.shift();
  const t = y.length < 3;
  return y.push(e), t;
}
async function se(e) {
  const t = e.id;
  if (e.method !== "save") return c(t, "invalid", `downloads has no method ${e.method}`);
  const n = a(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", o = typeof n.mime == "string" ? n.mime : "application/octet-stream", l = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (l === null)
    return c(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (ne(l) > A)
    return c(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: A
    });
  if (!(ae(Date.now()) || await z("This page saves many files. Allow it to save another?", "Allow"))) return c(t, "denied", "The person did not allow the download.");
  let m;
  try {
    m = re(l);
  } catch {
    return c(t, "invalid", "content_base64 is not valid");
  }
  const P = oe(r), x = URL.createObjectURL(new Blob([m.buffer], { type: o })), p = document.createElement("a");
  return p.href = x, p.download = P, document.body.appendChild(p), p.click(), p.remove(), setTimeout(() => URL.revokeObjectURL(x), 1e3), { v: O, type: "response", id: t, result: { name: P, bytes: m.length } };
}
function D(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function L() {
  return new URL(location.href).searchParams.get("board");
}
function I(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function F() {
  if (!_) return;
  const e = L();
  D(e) ? i(b("canvas.play", { board: e })) : i(b("canvas.stop"));
}
function ie(e) {
  switch (e.name) {
    case "page.ready":
      S("ready");
      return;
    case "page.error": {
      const t = a(e.data) ? e.data : {};
      typeof t.message == "string" && W(t.message);
      return;
    }
    case "canvas.open": {
      const t = a(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = L();
      k && D(t) && n !== t && I(t, n !== null);
      return;
    }
    case "canvas.close":
      k && L() !== null && I(null, !1);
      return;
  }
}
v.addEventListener("click", () => {
  _ && i(b("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || g.open || L() === null || i(b("canvas.stop"));
});
window.addEventListener("popstate", F);
window.addEventListener("message", (e) => {
  if (!u.contentWindow || e.source !== u.contentWindow) return;
  const t = e.data;
  if (!a(t) || t.v !== O || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && Q(n);
      return;
    case "request":
      te(n);
      return;
    case "event":
      ie(n);
      return;
    case "cancel":
      typeof n.id == "string" && w.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", N);
if (s.reload) {
  const e = new EventSource(s.reload);
  e.onmessage = () => {
    T = null, _ = !1, v.disabled = !0, q();
  };
}
q();
