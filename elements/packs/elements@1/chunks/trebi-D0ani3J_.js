import { e as N, a as F, b as V, c as z, d as W, P as x, C as H, f as J, M as R, g as G } from "./protocol-DeqDdhyd.js";
const X = ':root{--t-radius: 8px;--t-font-sans: "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif;--t-font-mono: ui-monospace, "SF Mono", Menlo, monospace}:root,:root[data-theme=dark]{color-scheme:dark;--t-background: oklch(.158 .007 258.4);--t-foreground: oklch(.944 .01 252.8);--t-panel: oklch(.19 .009 255.6);--t-muted: oklch(.216 .013 258.4);--t-muted-foreground: oklch(.668 .026 254);--t-text-faint: oklch(.61 .024 255);--t-accent: oklch(.246 .015 256.8);--t-accent-soft: oklch(.67 .174 270.6 / .2);--t-primary: oklch(.67 .174 270.6);--t-primary-foreground: oklch(.158 .007 258.4);--t-border: oklch(.237 .015 256.8);--t-border-strong: oklch(.282 .019 254.8);--t-border-soft: oklch(.198 .012 256.8);--t-run: oklch(.72 .15 235);--t-ok: oklch(.779 .165 157.3);--t-wait: oklch(.785 .146 73.8);--t-fail: oklch(.663 .193 22.3);--t-idle: oklch(.459 .025 252.7);--t-overlay-shadow: 0 8px 24px oklch(0 0 0 / .502);--t-chart-1: oklch(.7 .17 270);--t-chart-2: oklch(.8 .15 160);--t-chart-3: oklch(.72 .15 235);--t-chart-4: oklch(.82 .14 75);--t-chart-5: oklch(.68 .19 22);--t-chart-6: oklch(.8 .1 210);--t-chart-7: oklch(.7 .17 320);--t-chart-8: oklch(.82 .12 120)}:root[data-theme=light]{color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}@media(prefers-color-scheme:light){:root:not([data-theme=dark]){color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}}';
function Y(s, t = document.documentElement) {
  t.dataset.theme = s.mode, t.style.colorScheme = s.mode;
}
const B = "trebi-defaults";
function K(s = document) {
  if (s.getElementById(B)) return;
  const t = s.createElement("style");
  t.id = B, t.textContent = X, s.head.prepend(t);
}
class p extends Error {
  code;
  details;
  /** The trace of the call in the log of an app. */
  trace;
  constructor(t, e, r, n) {
    super(e), this.name = "BridgeError", this.code = t, this.details = r, this.trace = n;
  }
}
const Q = "trebi.js/1", Z = 3e3;
class tt {
  #t;
  #r;
  #s;
  #e;
  #n = /* @__PURE__ */ new Map();
  #o = /* @__PURE__ */ new Map();
  #c = /* @__PURE__ */ new Map();
  #i = null;
  #a = null;
  #d = 0;
  /** Takes each failed request, except the ones of the log itself. */
  onFail;
  constructor(t = window, e = {}) {
    this.#t = t, this.#r = e.runtime ?? Q, this.#s = e.helloEveryMs ?? 250;
    const r = v();
    this.#e = r ? new it(r) : new et(t, this.#h, this.#p);
  }
  /** The ready frame, or null before the handshake ends. */
  get ready() {
    return this.#i;
  }
  /** Sends hello until the host answers ready. Fails with no_host when nobody answers. */
  connect(t = Z) {
    return this.#i ? Promise.resolve(this.#i) : (this.#a ??= this.#l(t).then((e) => (this.#i = e, e)).finally(() => {
      this.#a = null;
    }), this.#a);
  }
  /** An error frame of the host refuses the page. Its error is then the failure of the handshake. */
  async #l(t) {
    const e = await this.#e.hello(N(this.#r), {
      timeoutMs: t,
      everyMs: this.#s
    });
    if (e.type !== "ready") throw new p(e.error.code, e.error.message, e.error.details);
    return e;
  }
  async request(t, e = {}) {
    try {
      return await this.#u(t, e);
    } catch (r) {
      throw r instanceof p && t.capability !== "log" && this.onFail?.(t, r), r;
    }
  }
  async #u(t, e) {
    await this.connect();
    const r = `r${++this.#d}`;
    return new Promise((n, o) => {
      let i;
      const h = new AbortController(), l = () => u(e.signal?.reason ?? new DOMException("Aborted", "AbortError")), d = () => {
        clearTimeout(i), e.signal?.removeEventListener("abort", l), this.#n.delete(r);
      }, u = (a) => {
        this.#n.has(r) && (d(), h.abort(), this.#e.post(z(r)), o(a));
      };
      if (e.signal?.aborted) {
        o(e.signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      this.#n.set(r, { resolve: (a) => n(a), reject: o, done: d }), e.signal?.addEventListener("abort", l), e.timeoutMs !== void 0 && (i = setTimeout(
        () => u(new p("timeout", `no answer in ${e.timeoutMs} ms`)),
        e.timeoutMs
      ));
      const { transfer: g, keepalive: c } = e;
      this.#e.send(F(t, r), { transfer: g, keepalive: c, signal: h.signal }).then(
        (a) => this.#f(a),
        (a) => this.#g(r, (f) => f.reject(a))
      );
    });
  }
  /** Listens to an event of the host. It returns a function that stops the listener. */
  on(t, e) {
    const r = this.#o.get(t) ?? /* @__PURE__ */ new Set();
    return r.add(e), this.#o.set(t, r), () => r.delete(e);
  }
  /** The newest data of an event, or undefined when none came. */
  last(t) {
    return this.#c.get(t);
  }
  /** Tells the host about the page. Nobody answers an event. */
  emit(t, e) {
    this.#t.parent !== this.#t && this.#e.post(V(t, e));
  }
  close() {
    this.#e.close();
    for (const t of [...this.#n.values()])
      t.done(), t.reject(new p("no_host", "the bridge is closed"));
  }
  #h = (t) => {
    this.#i = t;
  };
  #p = (t, e) => {
    this.#c.set(t, e);
    for (const r of this.#o.get(t) ?? []) r(e);
  };
  #f(t) {
    this.#g(t.id, (e) => {
      t.type === "response" ? e.resolve(t.result) : e.reject(new p(t.error.code, t.error.message, t.error.details, t.trace));
    });
  }
  #g(t, e) {
    const r = this.#n.get(t);
    r && (r.done(), e(r));
  }
}
class et {
  #t;
  #r;
  #s;
  // Ends each request that the host did not answer yet, by id.
  #e = /* @__PURE__ */ new Map();
  #n = null;
  constructor(t, e, r) {
    this.#t = t, this.#r = e, this.#s = r, t.addEventListener("message", this.#o);
  }
  hello(t, { timeoutMs: e, everyMs: r }) {
    return this.#t.parent === this.#t ? Promise.reject(new p("no_host", "the page has no host")) : new Promise((n, o) => {
      const i = setInterval(() => this.post(t), r), h = setTimeout(() => {
        l(), o(new p("no_host", "the host did not answer"));
      }, e), l = () => {
        clearInterval(i), clearTimeout(h), this.#n = null;
      };
      this.#n = (d) => {
        l(), n(d);
      }, this.post(t);
    });
  }
  send(t, { transfer: e }) {
    return new Promise((r) => {
      this.#e.set(t.id, r), this.#t.parent.postMessage(t, "*", e);
    });
  }
  post(t) {
    this.#t.parent.postMessage(t, "*");
  }
  close() {
    this.#t.removeEventListener("message", this.#o), this.#e.clear();
  }
  #o = (t) => {
    if (t.source !== this.#t.parent) return;
    const e = W(t.data);
    if (e)
      switch (e.type) {
        case "ready":
          this.#r(e), this.#n?.(e);
          return;
        case "response":
        case "error": {
          const r = this.#e.get(e.id);
          this.#e.delete(e.id), r?.(e);
          return;
        }
        case "event":
          this.#s(e.name, e.data);
      }
  };
}
function m(s) {
  return typeof s == "object" && s !== null;
}
function A(s) {
  return typeof s == "string" ? s : "";
}
function O(s, t) {
  const e = m(t) && m(t.error) ? t.error : {}, r = A(e.code) || (s === 401 ? "unauthorized" : s === 429 ? "rate_limited" : "unavailable"), n = A(e.message) || (s === 0 ? "The call did not reach the app." : `the bridge answered ${s}`), o = m(e.details) ? e.details : void 0;
  return o ? { code: r, message: n, details: o } : { code: r, message: n };
}
function T(s, { code: t, message: e, details: r }) {
  return {
    v: x,
    type: "error",
    id: s,
    error: r ? { code: t, message: e, details: r } : { code: t, message: e }
  };
}
const C = 64 * 1024 * 1024, rt = 3, j = 6e4;
function st(s) {
  const t = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(s.length * 3 / 4) - t);
}
function nt(s) {
  if (typeof s != "string") return "download";
  const t = (s.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
function ot(s, t) {
  const { id: e } = s, r = (g, c, a) => T(e, a ? { code: g, message: c, details: a } : { code: g, message: c });
  if (s.method !== "save") return r("invalid", `downloads has no method ${s.method}`);
  const n = m(s.args) ? s.args : {}, o = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (o === null)
    return r("invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (st(o) > C)
    return r("too_large", "the file is over 64 MiB", { what: "download", limit: C });
  let i;
  try {
    const g = atob(o);
    i = new Uint8Array(g.length);
    for (let c = 0; c < g.length; c++) i[c] = g.charCodeAt(c);
  } catch {
    return r("invalid", "content_base64 is not valid");
  }
  const h = Date.now();
  for (; t.length > 0 && h - (t[0] ?? h) >= j; ) t.shift();
  if (t.length >= rt)
    return r("rate_limited", "this page saves too many files; wait a minute", {
      retry_after_ms: j - (h - (t[0] ?? h))
    });
  t.push(h);
  const l = typeof n.mime == "string" ? n.mime : "application/octet-stream", d = URL.createObjectURL(new Blob([i.buffer], { type: l })), u = document.createElement("a");
  return u.href = d, u.download = nt(n.name), document.body.appendChild(u), u.click(), u.remove(), setTimeout(() => URL.revokeObjectURL(d), 1e3), { v: x, type: "response", id: e, result: { name: u.download, bytes: i.length } };
}
class it {
  #t;
  // When each save of the last minute started.
  #r = [];
  // base is /apps/<name>/.
  constructor(t) {
    this.#t = `${t}_trebi/bridge`;
  }
  async hello(t) {
    const { status: e, body: r } = await this.#s({ hello: t });
    return e === 200 && m(r) && r.type === "ready" ? r : T("", O(e, r));
  }
  async send(t, { signal: e, keepalive: r }) {
    if (t.capability === "downloads") return ot(t, this.#r);
    const { status: n, body: o, trace: i } = await this.#s({ request: t }, { signal: e, keepalive: r });
    if (n === 202) {
      const h = m(o) && m(o.error) ? o.error : {};
      return { ...T(t.id, {
        code: "held",
        message: A(h.message) || "The call is held.",
        ...m(o) ? { details: o } : {}
      }), trace: i };
    }
    return n === 200 && m(o) && o.type === "response" ? o : { ...T(t.id, O(n, o)), trace: i };
  }
  post() {
  }
  close() {
  }
  /** Posts one call. Status 0 means that the route did not answer. */
  async #s(t, e = {}) {
    try {
      const r = await fetch(this.#t, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(t),
        ...e
      }), n = r.headers.get("x-trebi-trace") ?? void 0;
      return { status: r.status, body: await r.json().catch(() => null), trace: n };
    } catch {
      return { status: 0, body: null };
    }
  }
}
const at = /^(?:\/m\/[^/]+)?\/apps\/[a-z0-9][a-z0-9-]*\//;
function v() {
  return typeof location > "u" ? null : at.exec(location.pathname)?.[0] ?? null;
}
const ct = {
  index: () => Promise.reject(new Error("the data reader is not loaded")),
  rows: () => Promise.reject(new Error("the data reader is not loaded"))
};
class lt {
  constructor(t, e = ct) {
    this.bridge = t, this.reader = e;
  }
  bridge;
  reader;
  index(t) {
    return this.reader.index(t);
  }
  rows(t, e) {
    return this.reader.rows(t, e);
  }
  async list() {
    return (await this.bridge.request({
      capability: "data",
      method: "list"
    })).datasets;
  }
  refresh(t, e) {
    return this.bridge.request({
      capability: "data",
      method: "refresh",
      args: { dataset: t, inputs: e }
    });
  }
  append(t, e, r) {
    return this.bridge.request({
      capability: "data",
      method: "append",
      args: { dataset: t, columns: e, rows: r }
    });
  }
}
class ht {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  call(t, e, r, n) {
    return this.bridge.request({
      capability: "connectors",
      method: "call",
      args: { connection: t, operation: e, input: r, save_as: n?.saveAs, display: n?.display }
    });
  }
}
class dt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async get(t, e) {
    return (await this.bridge.request({
      capability: "db",
      method: "get",
      args: { collection: t, key: e }
    })).record;
  }
  put(t, e, r, n) {
    return this.bridge.request({
      capability: "db",
      method: "put",
      args: { collection: t, key: e, doc: r, if_revision: n }
    });
  }
  list(t, e = {}) {
    return this.bridge.request({
      capability: "db",
      method: "list",
      args: { collection: t, ...e }
    });
  }
  async delete(t, e) {
    return (await this.bridge.request({
      capability: "db",
      method: "delete",
      args: { collection: t, key: e }
    })).deleted;
  }
}
class ut {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  ask(t, e = {}) {
    return this.bridge.request({
      capability: "ask",
      method: "ask",
      args: { prompt: t, data: e.data, format: e.json ? "json" : "text" }
    });
  }
}
const D = [1e3, 2e3, 4e3, 8e3, 15e3], gt = /* @__PURE__ */ new Set(["user", "assistant", "tool", "permission", "page_action"]), pt = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (s) => s.toString(16)).join("-");
class ft {
  constructor(t, e = v() ?? "") {
    this.bridge = t, this.base = e;
  }
  bridge;
  base;
  #t = /* @__PURE__ */ new Map();
  options() {
    return this.bridge.request({ capability: "chat", method: "chat.options" });
  }
  open(t = {}) {
    return this.bridge.request({ capability: "chat", method: "chat.open", args: t });
  }
  send(t, e, r = {}) {
    return this.bridge.request({
      capability: "chat",
      method: "chat.send",
      args: { thread: t, text: e, data: r.data, idempotency_key: r.key ?? pt() }
    });
  }
  async interrupt(t) {
    await this.bridge.request({ capability: "chat", method: "chat.interrupt", args: { thread: t } });
  }
  async answer(t, e, r) {
    await this.bridge.request({
      capability: "chat",
      method: "chat.answer",
      args: { thread: t, permission_id: e, decision: r }
    });
  }
  async threads() {
    return (await this.bridge.request({
      capability: "chat",
      method: "chat.threads"
    })).threads;
  }
  history(t, e = {}) {
    return this.bridge.request({
      capability: "chat",
      method: "chat.history",
      args: { thread: t, ...e }
    });
  }
  async close(t) {
    await this.bridge.request({ capability: "chat", method: "chat.close", args: { thread: t } });
  }
  /** A hidden page with no turn in progress has no stream. */
  follow(t, { after: e = 0, onFrame: r, onState: n }) {
    let o = null, i, h = 0, l = e, d = !1, u = !1;
    const g = () => document.hidden && !d, c = () => {
      clearTimeout(i), o?.close(), o = null;
    }, a = () => {
      !o || !g() || (c(), n?.("closed"));
    }, f = () => {
      if (c(), u || g()) return;
      const E = new URLSearchParams({ thread: t, after: String(l) }), y = new EventSource(`${this.base}${H}?${E}`);
      o = y, y.onopen = () => {
        h = 0, n?.("open");
      }, y.addEventListener(J, ($) => {
        if (o !== y) return;
        const w = JSON.parse($.data);
        w.seq > 0 && (l = w.seq), gt.has(w.type) ? d = !0 : (w.type === "result" || w.type === "error") && (d = !1), r(w), a();
      }), y.onerror = () => {
        o === y && (c(), n?.("retry"), i = setTimeout(f, D[Math.min(h++, D.length - 1)]));
      };
    }, b = () => {
      document.hidden ? a() : o || f();
    };
    return document.addEventListener("visibilitychange", b), f(), () => {
      u = !0, document.removeEventListener("visibilitychange", b), c();
    };
  }
  // A second attach of a thread keeps the stream, so a new view replays nothing.
  attach(t, e) {
    let r = this.#t.get(t);
    if (r) r.o = e;
    else {
      const i = { o: e, ids: /* @__PURE__ */ new Set(), sent: Promise.resolve(), stop: () => {
      } };
      this.#t.set(t, i), i.stop = this.follow(t, {
        onFrame: (h) => {
          h.page_call && this.#r(t, i, h.page_call);
        }
      }), r = i;
    }
    const n = r, o = this.bridge.request({
      capability: "chat",
      method: "chat.attach",
      args: { thread: t, actions: e.actions, view: e.view }
    }).then(
      (i) => {
        n.ids.add(i.attach_id);
      },
      // A refusal also reaches the page at its next call of the thread.
      () => {
      }
    );
    return n.sent = o, () => {
      n.sent !== o || this.#t.get(t) !== n || (n.stop(), this.#t.delete(t));
    };
  }
  async #r(t, e, r) {
    if (await e.sent, !e.ids.has(r.attach_id)) return;
    let n;
    try {
      const o = await e.o.onCall(r);
      n = { ok: !0, output: o.output, undo: o.undo && !0 };
    } catch (o) {
      n = { ok: !1, error: o instanceof Error ? o.message : String(o) };
    }
    await this.bridge.request({
      capability: "chat",
      method: "chat.page_result",
      args: { thread: t, call_id: r.call_id, ...n }
    }).catch(() => {
    });
  }
}
class mt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async save(t, e, r = "application/octet-stream") {
    const n = typeof e == "string" ? new TextEncoder().encode(e) : new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    await this.bridge.request({
      capability: "downloads",
      method: "save",
      args: { name: t, mime: r, content_base64: P(n) }
    });
  }
}
class bt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async put(t, e, r = "application/octet-stream") {
    const n = new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    return (await this.bridge.request({
      capability: "assets",
      method: "put",
      args: { name: t, mime: r, content_base64: P(n) }
    })).path;
  }
  async list() {
    return (await this.bridge.request({
      capability: "assets",
      method: "list"
    })).assets;
  }
}
class yt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async list(t = {}) {
    return (await this.bridge.request({
      capability: "comments",
      method: "list",
      args: t
    })).comments;
  }
  add(t) {
    return this.bridge.request({
      capability: "comments",
      method: "add",
      args: t
    });
  }
}
class wt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  get() {
    return this.bridge.request({ capability: "user", method: "get" });
  }
}
function P(s) {
  let t = "";
  for (let e = 0; e < s.length; e += 32768)
    t += String.fromCharCode(...s.subarray(e, e + 32768));
  return btoa(t);
}
const kt = /^[a-z][a-z0-9_]{0,31}$/, k = /* @__PURE__ */ new Map(), L = /* @__PURE__ */ new Set(), I = () => {
  for (const s of L) s();
}, S = {
  /** It returns a function that removes the action. */
  define(s, t) {
    if (!kt.test(s)) throw new Error(`bad page action name ${s}`);
    if (k.has(s)) throw new Error(`the page action ${s} is already defined`);
    return k.set(s, t), I(), () => {
      k.get(s) === t && k.delete(s) && I();
    };
  },
  /** Calls `fn` after each define and remove. It returns a function that stops it. */
  subscribe(s) {
    return L.add(s), () => L.delete(s);
  },
  list() {
    return [...k].map(([s, { title: t, description: e, input: r }]) => ({
      name: s,
      title: t,
      description: e,
      input: r
    }));
  },
  /** Runs one action. The result has the shape that `onCall` of `chat.attach` returns. */
  async run(s, t) {
    const e = k.get(s);
    if (!e) throw new Error(`no page action ${s}`);
    return { output: await e.run(t), undo: e.undo?.bind(e) };
  }
};
function vt(s) {
  const t = s.parent, e = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Map();
  let n = !1, o = !1, i = !1, h = !1;
  const l = (c) => t.postMessage({ trebi: "page", ...c }, "*"), d = () => {
    !o || i || (i = !0, setTimeout(() => {
      i = !1;
      const c = s.document.querySelector("t-app")?.route, a = c ? [c.view, c.id].filter(Boolean).join("/") : s.location.hash.replace(/^#\/?|\?.*$/g, "");
      l({ type: "actions", view: a, actions: S.list() });
    }));
  }, u = async (c, a, f) => {
    try {
      const { output: b, undo: E } = await S.run(a, f);
      E && r.set(c, E), l({ type: "result", call_id: c, ok: !0, output: b, undo: !!E });
    } catch (b) {
      l({ type: "result", call_id: c, ok: !1, error: b.message });
    }
  }, g = () => {
    s.document.querySelector("t-sheet[open] :is(form, t-form, t-record-form)") ? setTimeout(g, 500) : s.location.reload();
  };
  return s.addEventListener("message", (c) => {
    const a = c.data;
    if (!(c.source !== t || a?.trebi !== "host"))
      if (a.type === "hello") {
        if (o = !0, n !== !!a.agent) {
          n = !!a.agent;
          for (const f of e) f();
        }
        d();
      } else a.type === "run" ? u(a.call_id, a.name, a.input) : a.type === "undo" ? (r.get(a.call_id)?.(), r.delete(a.call_id)) : a.type === "reload" && !h && (h = !0, g());
  }), s.addEventListener("hashchange", d), S.subscribe(d), l({ type: "ready" }), {
    get agent() {
      return n;
    },
    subscribe(c) {
      return e.add(c), () => e.delete(c);
    }
  };
}
const Et = 2e3, _t = 60, Tt = 1024, Mt = /password|secret|token|authorization|cookie|api[_-]?key/i;
let M = null;
const _ = (s) => (t, e) => M?.write(s, t, e), St = {
  debug: _("debug"),
  info: _("info"),
  warn: _("warn"),
  error: _("error")
}, U = (s) => new TextEncoder().encode(JSON.stringify(s)).length;
function q(s) {
  return s.replace(/(_trebi\/records\/[^/]+\/)(?!aggregate$)[^/]+/, "$1:id").split("/").map((t) => /^(\d+|(?=.*\d).{8,})$/.test(t) ? ":id" : t).join("/");
}
function qt(s) {
  try {
    const t = JSON.parse(
      JSON.stringify(s, (e, r) => Mt.test(e) ? "‹hidden›" : r)
    );
    return U(t) > Tt ? { cut: !0 } : t;
  } catch {
    return { unreadable: !0 };
  }
}
function At(s) {
  for (const t of ["stack", "msg", "err", "url", "event"]) {
    let e = s[t];
    for (; e && U(s) > G; )
      e = e.slice(0, Math.floor(e.length * 0.75)), s[t] = e;
  }
  return s;
}
class Lt {
  // base is /apps/<name>/.
  constructor(t, e, r = window) {
    this.bridge = t, this.base = e, this.win = r;
  }
  bridge;
  base;
  win;
  #t = [];
  // When each line of the last minute came.
  #r = [];
  #s = 0;
  #e;
  /** Takes the calls of `log` and catches the failures. It returns a function that stops. */
  start() {
    const { win: t, bridge: e } = this, r = (l) => this.#l(l.error ?? l.message), n = (l) => this.#l(l.reason), o = () => {
      t.document.hidden && this.#a(!0);
    }, i = t.fetch, h = async (l, d) => {
      const u = this.#u(l);
      if (u === null) return i.call(t, l, d);
      const g = l instanceof t.Request ? l : void 0, c = (d?.method ?? g?.method ?? "GET").toUpperCase();
      try {
        const a = await i.call(t, l, d);
        return a.status >= 500 && this.#h(c, u, a.status, a.headers.get("x-trebi-trace")), a;
      } catch (a) {
        throw (d?.signal ?? g?.signal)?.aborted || this.#h(c, u, 0, null), a;
      }
    };
    return M = this, t.fetch = h, t.addEventListener("error", r), t.addEventListener("unhandledrejection", n), t.document.addEventListener("visibilitychange", o), e.onFail = ({ capability: l, method: d }, { code: u, message: g, trace: c }) => this.write("error", "bridge.fail", { msg: g, capability: l, method: d, code: u }, { trace: c }), () => {
      clearTimeout(this.#e), M === this && (M = null), t.fetch = i, t.removeEventListener("error", r), t.removeEventListener("unhandledrejection", n), t.document.removeEventListener("visibilitychange", o), e.onFail = void 0;
    };
  }
  write(t, e, r = {}, n = {}) {
    if (!this.#o()) {
      this.#s++, this.#i();
      return;
    }
    const { msg: o, ...i } = r, h = { ...this.#n(t, e), ...n };
    typeof o == "string" ? h.msg = o : o !== void 0 && (i.msg = o);
    for (const [l, d] of Object.entries(i))
      d instanceof this.win.Error && (h.err = d.message, h.stack = d.stack, delete i[l]);
    Object.keys(i).length > 0 && (h.fields = qt(i)), this.#c(h);
  }
  #n(t, e) {
    const { pathname: r, hash: n } = this.win.location, o = q(r) + q(n.split("?")[0] ?? "");
    return { ts: (/* @__PURE__ */ new Date()).toISOString(), level: t, event: e, url: o };
  }
  /** Counts one line against the limit of the minute. */
  #o() {
    const t = Date.now();
    for (; this.#r.length > 0 && t - (this.#r[0] ?? t) >= 6e4; ) this.#r.shift();
    return this.#r.length >= _t ? !1 : (this.#r.push(t), !0);
  }
  #c(t) {
    this.#t.push(At(t)), this.#t.length >= R ? this.#a() : this.#i();
  }
  #i() {
    this.#e ??= setTimeout(() => this.#a(), Et);
  }
  #a(t = !1) {
    if (clearTimeout(this.#e), this.#e = void 0, this.#s > 0 && this.#o()) {
      const r = this.#s;
      this.#s = 0, this.#t.push({ ...this.#n("warn", "log.dropped"), fields: { count: r } });
    }
    const e = this.#t.splice(0, R);
    e.length > 0 && this.#d(e, t), (this.#t.length > 0 || this.#s > 0) && this.#i();
  }
  async #d(t, e) {
    try {
      if (!(await this.bridge.connect()).capabilities.includes("log")) return;
      await this.bridge.request(
        { capability: "log", method: "log.write", args: { lines: t } },
        { keepalive: e }
      );
    } catch {
    }
  }
  #l(t) {
    const e = t instanceof this.win.Error ? t : void 0, r = e?.message ?? String(t);
    this.write("error", "page.error", {}, { err: r, stack: e?.stack });
  }
  /** The path of a call to the app address, else null. The bridge reports its own calls. */
  #u(t) {
    let e;
    try {
      const n = t instanceof this.win.Request ? t.url : t;
      e = new URL(n, this.win.document.baseURI);
    } catch {
      return null;
    }
    const { origin: r } = this.win.location;
    return e.origin !== r || !e.pathname.startsWith(this.base) || e.pathname === `${this.base}_trebi/bridge` ? null : e.pathname;
  }
  #h(t, e, r, n) {
    this.write(
      "error",
      "fetch.fail",
      { method: t, path: q(e), status: r },
      { trace: n ?? void 0 }
    );
  }
}
class xt {
  protocol = x;
  host = null;
  #t;
  #r = /* @__PURE__ */ new Map();
  #s;
  #e = !1;
  constructor(t, e = {}) {
    this.#t = t, this.#s = e.data;
    const r = e.root ?? (typeof document > "u" ? null : document.documentElement);
    r && t.on("theme", (n) => Y(n, r));
  }
  async use(t) {
    let e = [];
    try {
      e = (await this.#t.connect()).capabilities;
    } catch (n) {
      if (!(n instanceof p) || n.code !== "no_host") throw n;
      if (t !== "data" || !this.#s) return null;
      e = ["data"];
    }
    if (!e.includes(t)) return null;
    let r = this.#r.get(t);
    return r || (r = this.#n(t), this.#r.set(t, r)), r;
  }
  theme() {
    return this.#t.last("theme") ?? null;
  }
  onTheme(t) {
    return this.#t.on("theme", t);
  }
  onDatasetChanged(t) {
    return this.#t.on("dataset.changed", t);
  }
  on(t, e) {
    return this.#t.on(t, e);
  }
  emit(t, e) {
    this.#t.emit(t, e);
  }
  ready() {
    this.#e || (this.#e = !0, this.#t.emit("page.ready", void 0));
  }
  records(t) {
    const e = v();
    if (!e) return null;
    const r = async () => (await import("./records-C8-dRWya.js")).recordsClient(e, t);
    return {
      list: async (n) => (await r()).list(n),
      get: async (n) => (await r()).get(n),
      add: async (n, o) => (await r()).add(n, o),
      change: async (n, o, i) => (await r()).change(n, o, i),
      remove: async (n, o) => (await r()).remove(n, o),
      aggregate: async (n) => (await r()).aggregate(n)
    };
  }
  async recordTypes() {
    const t = v();
    if (!t) throw new p("unavailable", "only an app page has records");
    return (await import("./records-C8-dRWya.js")).recordTypes(t);
  }
  live(t) {
    const e = v();
    if (!e) return null;
    let r = !1, n;
    return import("./records-C8-dRWya.js").then((o) => {
      r || (n = o.live(e, t));
    }), {
      close() {
        r = !0, n?.close();
      }
    };
  }
  #n(t) {
    const e = this.#t;
    switch (t) {
      case "data":
        return new lt(e, this.#s);
      case "connectors":
        return new ht(e);
      case "db":
        return new dt(e);
      case "ask":
        return new ut(e);
      case "downloads":
        return new mt(e);
      case "assets":
        return new bt(e);
      case "comments":
        return new yt(e);
      case "user":
        return new wt(e);
      case "chat":
        return new ft(e);
      case "log":
        return St;
    }
    throw new p("not_declared", `unknown capability ${t}`);
  }
}
const Rt = {
  index: async (s) => (await import("./registry-CERLozQD.js").then((t) => t.r)).DataRegistry.of().data.index(s),
  rows: async (s, t) => (await import("./registry-CERLozQD.js").then((e) => e.r)).DataRegistry.of().data.rows(s, t)
};
function Bt(s = window, t = {}) {
  if (s.trebi) return s.trebi;
  K(s.document);
  const e = new tt(s), r = new xt(e, { data: Rt, ...t });
  s.trebi = r;
  const n = v();
  n && (new Lt(e, n, s).start(), s.parent !== s && (r.host = vt(s))), e.connect().catch(() => {
  });
  const o = () => {
    s.document.documentElement.getAttribute("data-trebi-ready") !== "manual" && r.ready();
  };
  return s.document.readyState === "complete" ? o() : s.addEventListener("load", o, { once: !0 }), r;
}
typeof window < "u" && Bt();
export {
  tt as B,
  xt as T,
  p as a,
  S as b,
  vt as c,
  K as d,
  v as e,
  O as f,
  Bt as i,
  St as l
};
