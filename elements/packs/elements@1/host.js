import { P as _ } from "./chunks/protocol-Beqd64te.js";
const z = 64 * 1024 * 1024, N = 1e4;
function o(e) {
  return typeof e == "object" && e !== null;
}
const H = document.getElementById("trebi-host");
if (!H) throw new Error("host.html has no #trebi-host config");
const s = JSON.parse(H.textContent ?? "{}"), V = document.getElementById("shell"), X = document.getElementById("progress"), M = document.getElementById("banner"), T = document.getElementById("confirm"), ie = document.getElementById("confirm-text"), le = document.getElementById("confirm-once"), S = document.getElementById("play"), p = document.getElementById("updated"), ce = document.getElementById("updated-text"), de = document.getElementById("updated-show"), ue = document.getElementById("updated-close");
let d = document.getElementById("page");
const x = s.type === "canvas";
x && (S.hidden = !1);
if (s.title) {
  document.title = s.title;
  const e = document.getElementById("title");
  e && (e.textContent = s.title);
}
const Z = ["allow-scripts"];
s.popups && Z.push("allow-popups", "allow-popups-to-escape-sandbox");
d.setAttribute("sandbox", Z.join(" "));
S.disabled = !0;
function i(e) {
  d.contentWindow?.postMessage(e, "*");
}
function u(e, t) {
  return { v: _, type: "event", name: e, data: t };
}
function c(e, t, n, r) {
  return {
    v: _,
    type: "error",
    id: e,
    error: r ? { code: t, message: n, details: r } : { code: t, message: n }
  };
}
let P = null;
function G(e) {
  M.textContent = e, M.hidden = !1, P !== null && clearTimeout(P), P = setTimeout(() => {
    M.hidden = !0, P = null;
  }, N);
}
function fe(e) {
  const t = e.startsWith("#") ? e.slice(1) : e;
  return /^[A-Za-z0-9_.-]{1,128}$/.test(t) ? t : void 0;
}
function K() {
  const e = new URL(s.page, location.href), t = matchMedia("(prefers-color-scheme: dark)").matches;
  e.searchParams.set("theme", t ? "dark" : "light"), s.reload && e.searchParams.set("live", "1");
  const n = fe(location.hash);
  return n !== void 0 && (e.hash = n), e.href;
}
let I = null, C = !1, g = !1;
function he(e) {
  try {
    const n = JSON.parse(e)?.paths;
    return Array.isArray(n) ? n.filter((r) => typeof r == "string") : [];
  } catch {
    return [];
  }
}
function Q() {
  const e = matchMedia("(prefers-color-scheme: dark)").matches;
  i(u("theme", { mode: e ? "dark" : "light" }));
}
let h = "wait", f = null;
function pe(e, t) {
  if (e === "done" || t === "ready") return { state: "done", after: 0 };
  if (t === "timeout") return { state: e === "wait" ? "wait" : "done", after: 0 };
  if (t === "hello")
    return e === "loaded" ? { state: "hello", after: N } : { state: "hello", after: 0 };
  if (t === "load") {
    if (e === "wait") return { state: "loaded", after: 500 };
    if (e === "hello") return { state: "hello", after: N };
  }
  return { state: e, after: 0 };
}
function B(e) {
  if (h === "done") return;
  const t = pe(h, e);
  h = t.state, (t.after > 0 || h === "done") && (f !== null && clearTimeout(f), f = null), t.after > 0 && (f = setTimeout(() => {
    f = null, B("timeout");
  }, t.after)), h === "done" && (X.hidden = !0, V.setAttribute("aria-busy", "false"), g && !C && (g = !1, k()));
}
function Y(e) {
  const t = I ?? { x: 0, y: 0 };
  return e ? u("scroll.restore", { x: t.x, y: t.y, anchor: e }) : u("scroll.restore", { x: t.x, y: t.y });
}
function ee() {
  j = null, R = !1, S.disabled = !0, C = !1, g = !1, h = "wait", f !== null && clearTimeout(f), f = null, V.setAttribute("aria-busy", "true");
}
let m = null;
function k(e) {
  m?.remove(), m = null;
  const t = d.cloneNode(!1);
  t.addEventListener("load", () => {
    B("load"), (I || e) && i(Y(e));
  }), t.src = K(), d.replaceWith(t), d = t, ee(), X.hidden = !1;
}
function me(e) {
  m?.remove();
  const t = d.cloneNode(!1);
  t.addEventListener("load", () => {
    B("load"), (I || e) && i(Y(e)), m?.remove(), m = null;
  });
  const n = d;
  n.removeAttribute("id"), n.className = "stale", m = n, t.src = K(), n.after(t), d = t, ee();
}
let j = null, R = !1;
function ye(e) {
  return s.bridge ? (j ??= fetch(s.bridge, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cap: s.cap, hello: e })
  }).then(async (t) => {
    const n = await t.json().catch(() => null);
    if (!t.ok || !o(n) || n.type !== "ready")
      throw new Error(te(t.status, n));
    return n;
  }).catch((t) => {
    throw j = null, t;
  }), j) : Promise.reject(new Error("the page has no bridge"));
}
async function ge(e) {
  B("hello");
  try {
    let t;
    if (s.ready) t = s.ready;
    else if (s.bridge) t = await ye(e);
    else return;
    i(t), Q(), x && (R = !0, S.disabled = !1, ae());
  } catch (t) {
    G(t instanceof Error ? t.message : String(t));
  }
}
const L = /* @__PURE__ */ new Set();
function te(e, t) {
  const n = o(t) && o(t.error) ? t.error : {};
  return typeof n.message == "string" && n.message !== "" ? n.message : `the bridge answered ${e}`;
}
function ne(e, t, n) {
  const r = o(n) && o(n.error) ? n.error : {}, a = typeof r.code == "string" && r.code !== "" ? r.code : t === 401 ? "unauthorized" : t === 429 ? "rate_limited" : "unavailable", l = o(r.details) ? r.details : void 0;
  return c(e, a, te(t, n), l);
}
async function re(e, t) {
  return ie.textContent = e, le.textContent = t, T.returnValue = "", T.showModal(), new Promise((n) => {
    T.addEventListener(
      "close",
      () => {
        n(T.returnValue === "once");
      },
      { once: !0 }
    );
  });
}
function we(e) {
  const t = typeof e.title == "string" ? e.title : "", n = typeof e.summary == "string" ? e.summary : "", r = o(e.display) ? e.display : {}, a = typeof r.subject == "string" ? r.subject : "", l = typeof e.operation_label == "string" ? e.operation_label : typeof e.operation == "string" ? e.operation : "", w = [t, n, a].filter((v) => v !== "");
  return w.length > 0 ? w.join(`
`) : `The page wants to run ${l}.`;
}
async function ve(e, t) {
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
  const a = await r.json().catch(() => null);
  return r.ok && o(a) && a.type === "response" ? a : r.ok && o(a) && a.decision === "deny" ? c(e, "denied", "The person did not allow this change.") : ne(e, r.status, a);
}
async function be(e) {
  const t = e.id;
  if (t === "" || typeof e.capability != "string" || typeof e.method != "string") return;
  if (e.capability === "downloads") {
    const a = await ke(e);
    L.has(t) || i(a);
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
    L.has(t) || i(c(t, "unavailable", "The call did not reach the host."));
    return;
  }
  const r = await n.json().catch(() => null);
  if (!L.has(t)) {
    if (n.status === 202) {
      const a = o(r) && o(r.error) ? r.error : {};
      i(
        c(
          t,
          "held",
          typeof a.message == "string" && a.message !== "" ? a.message : "The call is held.",
          o(r) ? r : void 0
        )
      );
      return;
    }
    if (n.status === 409 && o(r) && o(r.error) && r.error.code === "confirm_required") {
      const a = o(r.error.details) ? r.error.details : {};
      if (!await re(we(a), "Allow once")) {
        i(c(t, "denied", "The person did not allow this change."));
        return;
      }
      const w = await ve(t, a);
      L.has(t) || i(w);
      return;
    }
    if (n.ok && o(r) && r.type === "response") {
      i(r);
      return;
    }
    i(ne(t, n.status, r));
  }
}
function Ee(e) {
  const t = e.endsWith("==") ? 2 : e.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(e.length * 3 / 4) - t);
}
function Te(e) {
  const t = atob(e), n = new Uint8Array(t.length);
  for (let r = 0; r < t.length; r++) n[r] = t.charCodeAt(r);
  return n;
}
function Le(e) {
  const t = (e.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
const E = [];
function xe(e) {
  for (; E.length > 0 && e - (E[0] ?? e) >= 6e4; ) E.shift();
  const t = E.length < 3;
  return E.push(e), t;
}
async function ke(e) {
  const t = e.id;
  if (e.method !== "save") return c(t, "invalid", `downloads has no method ${e.method}`);
  const n = o(e.args) ? e.args : {}, r = typeof n.name == "string" ? n.name : "download", a = typeof n.mime == "string" ? n.mime : "application/octet-stream", l = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (l === null)
    return c(t, "invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (Ee(l) > z)
    return c(t, "too_large", "the file is over 64 MiB", {
      what: "download",
      limit: z
    });
  if (!(xe(Date.now()) || await re("This page saves many files. Allow it to save another?", "Allow"))) return c(t, "denied", "The person did not allow the download.");
  let v;
  try {
    v = Te(l);
  } catch {
    return c(t, "invalid", "content_base64 is not valid");
  }
  const F = Le(r), J = URL.createObjectURL(new Blob([v.buffer], { type: a })), b = document.createElement("a");
  return b.href = J, b.download = F, document.body.appendChild(b), b.click(), b.remove(), setTimeout(() => URL.revokeObjectURL(J), 1e3), { v: _, type: "response", id: t, result: { name: F, bytes: v.length } };
}
function oe(e) {
  return typeof e != "string" || e === "" || e.length > 256 || e.startsWith("/") || e.includes("\\") ? !1 : e.split("/").every((t) => t !== "" && t !== "." && t !== "..");
}
function O() {
  return new URL(location.href).searchParams.get("board");
}
function D(e, t) {
  const n = new URL(location.href);
  e === null ? n.searchParams.delete("board") : n.searchParams.set("board", e);
  const r = n.pathname + n.search;
  t ? history.replaceState(null, "", r) : history.pushState(null, "", r);
}
function ae() {
  if (!R) return;
  const e = O();
  oe(e) ? i(u("canvas.play", { board: e })) : i(u("canvas.stop"));
}
function Se(e) {
  switch (e.name) {
    case "page.ready":
      B("ready");
      return;
    case "page.error": {
      const t = o(e.data) ? e.data : {};
      typeof t.message == "string" && G(t.message);
      return;
    }
    case "canvas.open": {
      const t = o(e.data) && typeof e.data.board == "string" ? e.data.board : "", n = O();
      x && oe(t) && n !== t && D(t, n !== null);
      return;
    }
    case "canvas.close":
      x && O() !== null && D(null, !1);
      return;
    case "page.scroll": {
      const t = o(e.data) ? e.data : {};
      typeof t.x == "number" && typeof t.y == "number" && (I = {
        x: t.x,
        y: t.y,
        ...o(t.anchor) ? { anchor: t.anchor } : {}
      });
      return;
    }
    case "page.live": {
      if (!o(e.data) || e.data.patch !== !0) return;
      C = !0, g && (g = !1, k());
      return;
    }
    case "page.patched": {
      const t = o(e.data) ? e.data : {}, n = Array.isArray(t.changes) ? t.changes : [];
      Be(n, typeof t.board == "string" ? t.board : void 0);
      return;
    }
    case "page.remount": {
      const t = o(e.data) ? e.data : {};
      me(o(t.anchor) ? t.anchor : void 0);
      return;
    }
  }
}
let y = null, A = [], U, se = 0;
function Be(e, t) {
  const n = t === void 0 ? e : e.filter((l) => l.kind === "board"), r = [...new Set(n.map((l) => l.label).filter((l) => l !== ""))];
  if (r.length === 0) return;
  const a = r.slice(0, 2).join(", ");
  ce.textContent = r.length > 2 ? `Updated · ${a} +${r.length - 2}` : `Updated · ${a}`, A = e.map((l) => l.target).filter((l) => l !== ""), U = t, se = 0, p.hidden = !1, W();
}
function W() {
  y !== null && clearTimeout(y), y = setTimeout(q, 8e3);
}
function $() {
  y !== null && (clearTimeout(y), y = null);
}
function q() {
  $(), p.hidden = !0;
}
p.addEventListener("pointerenter", $);
p.addEventListener("pointerleave", W);
p.addEventListener("focusin", $);
p.addEventListener("focusout", W);
de.addEventListener("click", () => {
  U !== void 0 ? i(u("live.jump", { board: U })) : A.length > 0 && i(u("live.jump", { target: A[se++ % A.length] }));
});
ue.addEventListener("click", q);
document.addEventListener("keydown", (e) => {
  e.key === "Escape" && !p.hidden && q();
});
S.addEventListener("click", () => {
  R && i(u("canvas.play", {}));
});
document.addEventListener("keydown", (e) => {
  e.key !== "Escape" || e.defaultPrevented || T.open || O() === null || i(u("canvas.stop"));
});
window.addEventListener("popstate", ae);
window.addEventListener("message", (e) => {
  if (!d.contentWindow || e.source !== d.contentWindow) return;
  const t = e.data;
  if (!o(t) || t.v !== _ || typeof t.type != "string") return;
  const n = t;
  switch (n.type) {
    case "hello":
      typeof n.runtime == "string" && ge(n);
      return;
    case "request":
      be(n);
      return;
    case "event":
      Se(n);
      return;
    case "cancel":
      typeof n.id == "string" && L.add(n.id);
      return;
  }
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", Q);
if (s.reload) {
  const e = new EventSource(s.reload);
  e.onmessage = () => {
    k();
  }, e.addEventListener("files", (t) => {
    const n = he(t.data);
    if (n.includes("trebi.json")) {
      location.reload();
      return;
    }
    if (x || C) {
      i(u("files.changed", { paths: n }));
      return;
    }
    g = !0, h === "done" && k();
  });
}
k();
