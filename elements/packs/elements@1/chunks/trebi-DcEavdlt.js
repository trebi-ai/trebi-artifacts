import { e as P, a as U, b as N, c as $, d as F, P as q, C as V, f as z, M as A, g as W } from "./protocol-DeqDdhyd.js";
const J = ':root{--t-radius: 8px;--t-font-sans: "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif;--t-font-mono: ui-monospace, "SF Mono", Menlo, monospace}:root,:root[data-theme=dark]{color-scheme:dark;--t-background: oklch(.158 .007 258.4);--t-foreground: oklch(.944 .01 252.8);--t-panel: oklch(.19 .009 255.6);--t-muted: oklch(.216 .013 258.4);--t-muted-foreground: oklch(.668 .026 254);--t-text-faint: oklch(.61 .024 255);--t-accent: oklch(.246 .015 256.8);--t-accent-soft: oklch(.67 .174 270.6 / .2);--t-primary: oklch(.67 .174 270.6);--t-primary-foreground: oklch(.158 .007 258.4);--t-border: oklch(.237 .015 256.8);--t-border-strong: oklch(.282 .019 254.8);--t-border-soft: oklch(.198 .012 256.8);--t-run: oklch(.72 .15 235);--t-ok: oklch(.779 .165 157.3);--t-wait: oklch(.785 .146 73.8);--t-fail: oklch(.663 .193 22.3);--t-idle: oklch(.459 .025 252.7);--t-overlay-shadow: 0 8px 24px oklch(0 0 0 / .502);--t-chart-1: oklch(.7 .17 270);--t-chart-2: oklch(.8 .15 160);--t-chart-3: oklch(.72 .15 235);--t-chart-4: oklch(.82 .14 75);--t-chart-5: oklch(.68 .19 22);--t-chart-6: oklch(.8 .1 210);--t-chart-7: oklch(.7 .17 320);--t-chart-8: oklch(.82 .12 120)}:root[data-theme=light]{color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}@media(prefers-color-scheme:light){:root:not([data-theme=dark]){color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}}';
function G(s, t = document.documentElement) {
  t.dataset.theme = s.mode, t.style.colorScheme = s.mode;
}
const L = "trebi-defaults";
function H(s = document) {
  if (s.getElementById(L)) return;
  const t = s.createElement("style");
  t.id = L, t.textContent = J, s.head.prepend(t);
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
const X = "trebi.js/1", Y = 3e3;
class K {
  #t;
  #r;
  #s;
  #e;
  #n = /* @__PURE__ */ new Map();
  #i = /* @__PURE__ */ new Map();
  #c = /* @__PURE__ */ new Map();
  #o = null;
  #a = null;
  #d = 0;
  /** Takes each failed request, except the ones of the log itself. */
  onFail;
  constructor(t = window, e = {}) {
    this.#t = t, this.#r = e.runtime ?? X, this.#s = e.helloEveryMs ?? 250;
    const r = w();
    this.#e = r ? new st(r) : new Q(t, this.#l, this.#p);
  }
  /** The ready frame, or null before the handshake ends. */
  get ready() {
    return this.#o;
  }
  /** Sends hello until the host answers ready. Fails with no_host when nobody answers. */
  connect(t = Y) {
    return this.#o ? Promise.resolve(this.#o) : (this.#a ??= this.#h(t).then((e) => (this.#o = e, e)).finally(() => {
      this.#a = null;
    }), this.#a);
  }
  /** An error frame of the host refuses the page. Its error is then the failure of the handshake. */
  async #h(t) {
    const e = await this.#e.hello(P(this.#r), {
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
    return new Promise((n, i) => {
      let o;
      const a = new AbortController(), c = () => u(e.signal?.reason ?? new DOMException("Aborted", "AbortError")), h = () => {
        clearTimeout(o), e.signal?.removeEventListener("abort", c), this.#n.delete(r);
      }, u = (l) => {
        this.#n.has(r) && (h(), a.abort(), this.#e.post($(r)), i(l));
      };
      if (e.signal?.aborted) {
        i(e.signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      this.#n.set(r, { resolve: (l) => n(l), reject: i, done: h }), e.signal?.addEventListener("abort", c), e.timeoutMs !== void 0 && (o = setTimeout(
        () => u(new p("timeout", `no answer in ${e.timeoutMs} ms`)),
        e.timeoutMs
      ));
      const { transfer: g, keepalive: d } = e;
      this.#e.send(U(t, r), { transfer: g, keepalive: d, signal: a.signal }).then(
        (l) => this.#f(l),
        (l) => this.#g(r, (k) => k.reject(l))
      );
    });
  }
  /** Listens to an event of the host. It returns a function that stops the listener. */
  on(t, e) {
    const r = this.#i.get(t) ?? /* @__PURE__ */ new Set();
    return r.add(e), this.#i.set(t, r), () => r.delete(e);
  }
  /** The newest data of an event, or undefined when none came. */
  last(t) {
    return this.#c.get(t);
  }
  /** Tells the host about the page. Nobody answers an event. */
  emit(t, e) {
    this.#t.parent !== this.#t && this.#e.post(N(t, e));
  }
  close() {
    this.#e.close();
    for (const t of [...this.#n.values()])
      t.done(), t.reject(new p("no_host", "the bridge is closed"));
  }
  #l = (t) => {
    this.#o = t;
  };
  #p = (t, e) => {
    this.#c.set(t, e);
    for (const r of this.#i.get(t) ?? []) r(e);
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
class Q {
  #t;
  #r;
  #s;
  // Ends each request that the host did not answer yet, by id.
  #e = /* @__PURE__ */ new Map();
  #n = null;
  constructor(t, e, r) {
    this.#t = t, this.#r = e, this.#s = r, t.addEventListener("message", this.#i);
  }
  hello(t, { timeoutMs: e, everyMs: r }) {
    return this.#t.parent === this.#t ? Promise.reject(new p("no_host", "the page has no host")) : new Promise((n, i) => {
      const o = setInterval(() => this.post(t), r), a = setTimeout(() => {
        c(), i(new p("no_host", "the host did not answer"));
      }, e), c = () => {
        clearInterval(o), clearTimeout(a), this.#n = null;
      };
      this.#n = (h) => {
        c(), n(h);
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
    this.#t.removeEventListener("message", this.#i), this.#e.clear();
  }
  #i = (t) => {
    if (t.source !== this.#t.parent) return;
    const e = F(t.data);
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
function f(s) {
  return typeof s == "object" && s !== null;
}
function M(s) {
  return typeof s == "string" ? s : "";
}
function x(s, t) {
  const e = f(t) && f(t.error) ? t.error : {}, r = M(e.code) || (s === 401 ? "unauthorized" : s === 429 ? "rate_limited" : "unavailable"), n = M(e.message) || (s === 0 ? "The call did not reach the app." : `the bridge answered ${s}`), i = f(e.details) ? e.details : void 0;
  return i ? { code: r, message: n, details: i } : { code: r, message: n };
}
function E(s, { code: t, message: e, details: r }) {
  return {
    v: q,
    type: "error",
    id: s,
    error: r ? { code: t, message: e, details: r } : { code: t, message: e }
  };
}
const R = 64 * 1024 * 1024, Z = 3, B = 6e4;
function tt(s) {
  const t = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(s.length * 3 / 4) - t);
}
function et(s) {
  if (typeof s != "string") return "download";
  const t = (s.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
function rt(s, t) {
  const { id: e } = s, r = (g, d, l) => E(e, l ? { code: g, message: d, details: l } : { code: g, message: d });
  if (s.method !== "save") return r("invalid", `downloads has no method ${s.method}`);
  const n = f(s.args) ? s.args : {}, i = typeof n.content_base64 == "string" ? n.content_base64 : null;
  if (i === null)
    return r("invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (tt(i) > R)
    return r("too_large", "the file is over 64 MiB", { what: "download", limit: R });
  let o;
  try {
    const g = atob(i);
    o = new Uint8Array(g.length);
    for (let d = 0; d < g.length; d++) o[d] = g.charCodeAt(d);
  } catch {
    return r("invalid", "content_base64 is not valid");
  }
  const a = Date.now();
  for (; t.length > 0 && a - (t[0] ?? a) >= B; ) t.shift();
  if (t.length >= Z)
    return r("rate_limited", "this page saves too many files; wait a minute", {
      retry_after_ms: B - (a - (t[0] ?? a))
    });
  t.push(a);
  const c = typeof n.mime == "string" ? n.mime : "application/octet-stream", h = URL.createObjectURL(new Blob([o.buffer], { type: c })), u = document.createElement("a");
  return u.href = h, u.download = et(n.name), document.body.appendChild(u), u.click(), u.remove(), setTimeout(() => URL.revokeObjectURL(h), 1e3), { v: q, type: "response", id: e, result: { name: u.download, bytes: o.length } };
}
class st {
  #t;
  // When each save of the last minute started.
  #r = [];
  // base is /apps/<name>/.
  constructor(t) {
    this.#t = `${t}_trebi/bridge`;
  }
  async hello(t) {
    const { status: e, body: r } = await this.#s({ hello: t });
    return e === 200 && f(r) && r.type === "ready" ? r : E("", x(e, r));
  }
  async send(t, { signal: e, keepalive: r }) {
    if (t.capability === "downloads") return rt(t, this.#r);
    const { status: n, body: i, trace: o } = await this.#s({ request: t }, { signal: e, keepalive: r });
    if (n === 202) {
      const a = f(i) && f(i.error) ? i.error : {};
      return { ...E(t.id, {
        code: "held",
        message: M(a.message) || "The call is held.",
        ...f(i) ? { details: i } : {}
      }), trace: o };
    }
    return n === 200 && f(i) && i.type === "response" ? i : { ...E(t.id, x(n, i)), trace: o };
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
const nt = /^\/apps\/[a-z0-9][a-z0-9-]*\//;
function w() {
  return typeof location > "u" ? null : nt.exec(location.pathname)?.[0] ?? null;
}
const it = {
  index: () => Promise.reject(new Error("the data reader is not loaded")),
  rows: () => Promise.reject(new Error("the data reader is not loaded"))
};
class ot {
  constructor(t, e = it) {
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
class at {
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
class ct {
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
class ht {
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
const O = [1e3, 2e3, 4e3, 8e3, 15e3], lt = /* @__PURE__ */ new Set(["user", "assistant", "tool", "permission", "page_action"]), dt = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (s) => s.toString(16)).join("-");
class ut {
  constructor(t, e = w() ?? "") {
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
      args: { thread: t, text: e, data: r.data, idempotency_key: r.key ?? dt() }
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
    let i = null, o, a = 0, c = e, h = !1, u = !1;
    const g = () => document.hidden && !h, d = () => {
      clearTimeout(o), i?.close(), i = null;
    }, l = () => {
      !i || !g() || (d(), n?.("closed"));
    }, k = () => {
      if (d(), u || g()) return;
      const j = new URLSearchParams({ thread: t, after: String(c) }), m = new EventSource(`${this.base}${V}?${j}`);
      i = m, m.onopen = () => {
        a = 0, n?.("open");
      }, m.addEventListener(z, (I) => {
        if (i !== m) return;
        const b = JSON.parse(I.data);
        b.seq > 0 && (c = b.seq), lt.has(b.type) ? h = !0 : (b.type === "result" || b.type === "error") && (h = !1), r(b), l();
      }), m.onerror = () => {
        i === m && (d(), n?.("retry"), o = setTimeout(k, O[Math.min(a++, O.length - 1)]));
      };
    }, S = () => {
      document.hidden ? l() : i || k();
    };
    return document.addEventListener("visibilitychange", S), k(), () => {
      u = !0, document.removeEventListener("visibilitychange", S), d();
    };
  }
  // A second attach of a thread keeps the stream, so a new view replays nothing.
  attach(t, e) {
    let r = this.#t.get(t);
    if (r) r.o = e;
    else {
      const o = { o: e, ids: /* @__PURE__ */ new Set(), sent: Promise.resolve(), stop: () => {
      } };
      this.#t.set(t, o), o.stop = this.follow(t, {
        onFrame: (a) => {
          a.page_call && this.#r(t, o, a.page_call);
        }
      }), r = o;
    }
    const n = r, i = this.bridge.request({
      capability: "chat",
      method: "chat.attach",
      args: { thread: t, actions: e.actions, view: e.view }
    }).then(
      (o) => {
        n.ids.add(o.attach_id);
      },
      // A refusal also reaches the page at its next call of the thread.
      () => {
      }
    );
    return n.sent = i, () => {
      n.sent !== i || this.#t.get(t) !== n || (n.stop(), this.#t.delete(t));
    };
  }
  async #r(t, e, r) {
    if (await e.sent, !e.ids.has(r.attach_id)) return;
    let n;
    try {
      const i = await e.o.onCall(r);
      n = { ok: !0, output: i.output, undo: i.undo && !0 };
    } catch (i) {
      n = { ok: !1, error: i instanceof Error ? i.message : String(i) };
    }
    await this.bridge.request({
      capability: "chat",
      method: "chat.page_result",
      args: { thread: t, call_id: r.call_id, ...n }
    }).catch(() => {
    });
  }
}
class gt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async save(t, e, r = "application/octet-stream") {
    const n = typeof e == "string" ? new TextEncoder().encode(e) : new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    await this.bridge.request({
      capability: "downloads",
      method: "save",
      args: { name: t, mime: r, content_base64: C(n) }
    });
  }
}
class pt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async put(t, e, r = "application/octet-stream") {
    const n = new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    return (await this.bridge.request({
      capability: "assets",
      method: "put",
      args: { name: t, mime: r, content_base64: C(n) }
    })).path;
  }
  async list() {
    return (await this.bridge.request({
      capability: "assets",
      method: "list"
    })).assets;
  }
}
class ft {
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
class mt {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  get() {
    return this.bridge.request({ capability: "user", method: "get" });
  }
}
function C(s) {
  let t = "";
  for (let e = 0; e < s.length; e += 32768)
    t += String.fromCharCode(...s.subarray(e, e + 32768));
  return btoa(t);
}
const bt = 2e3, yt = 60, wt = 1024, kt = /password|secret|token|authorization|cookie|api[_-]?key/i;
let _ = null;
const v = (s) => (t, e) => _?.write(s, t, e), vt = {
  debug: v("debug"),
  info: v("info"),
  warn: v("warn"),
  error: v("error")
}, D = (s) => new TextEncoder().encode(JSON.stringify(s)).length;
function T(s) {
  return s.replace(/(_trebi\/records\/[^/]+\/)(?!aggregate$)[^/]+/, "$1:id").split("/").map((t) => /^(\d+|(?=.*\d).{8,})$/.test(t) ? ":id" : t).join("/");
}
function Et(s) {
  try {
    const t = JSON.parse(
      JSON.stringify(s, (e, r) => kt.test(e) ? "‹hidden›" : r)
    );
    return D(t) > wt ? { cut: !0 } : t;
  } catch {
    return { unreadable: !0 };
  }
}
function _t(s) {
  for (const t of ["stack", "msg", "err", "url", "event"]) {
    let e = s[t];
    for (; e && D(s) > W; )
      e = e.slice(0, Math.floor(e.length * 0.75)), s[t] = e;
  }
  return s;
}
class Tt {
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
    const { win: t, bridge: e } = this, r = (c) => this.#h(c.error ?? c.message), n = (c) => this.#h(c.reason), i = () => {
      t.document.hidden && this.#a(!0);
    }, o = t.fetch, a = async (c, h) => {
      const u = this.#u(c);
      if (u === null) return o.call(t, c, h);
      const g = c instanceof t.Request ? c : void 0, d = (h?.method ?? g?.method ?? "GET").toUpperCase();
      try {
        const l = await o.call(t, c, h);
        return l.status >= 500 && this.#l(d, u, l.status, l.headers.get("x-trebi-trace")), l;
      } catch (l) {
        throw (h?.signal ?? g?.signal)?.aborted || this.#l(d, u, 0, null), l;
      }
    };
    return _ = this, t.fetch = a, t.addEventListener("error", r), t.addEventListener("unhandledrejection", n), t.document.addEventListener("visibilitychange", i), e.onFail = ({ capability: c, method: h }, { code: u, message: g, trace: d }) => this.write("error", "bridge.fail", { msg: g, capability: c, method: h, code: u }, { trace: d }), () => {
      clearTimeout(this.#e), _ === this && (_ = null), t.fetch = o, t.removeEventListener("error", r), t.removeEventListener("unhandledrejection", n), t.document.removeEventListener("visibilitychange", i), e.onFail = void 0;
    };
  }
  write(t, e, r = {}, n = {}) {
    if (!this.#i()) {
      this.#s++, this.#o();
      return;
    }
    const { msg: i, ...o } = r, a = { ...this.#n(t, e), ...n };
    typeof i == "string" ? a.msg = i : i !== void 0 && (o.msg = i);
    for (const [c, h] of Object.entries(o))
      h instanceof this.win.Error && (a.err = h.message, a.stack = h.stack, delete o[c]);
    Object.keys(o).length > 0 && (a.fields = Et(o)), this.#c(a);
  }
  #n(t, e) {
    const { pathname: r, hash: n } = this.win.location, i = T(r) + T(n.split("?")[0] ?? "");
    return { ts: (/* @__PURE__ */ new Date()).toISOString(), level: t, event: e, url: i };
  }
  /** Counts one line against the limit of the minute. */
  #i() {
    const t = Date.now();
    for (; this.#r.length > 0 && t - (this.#r[0] ?? t) >= 6e4; ) this.#r.shift();
    return this.#r.length >= yt ? !1 : (this.#r.push(t), !0);
  }
  #c(t) {
    this.#t.push(_t(t)), this.#t.length >= A ? this.#a() : this.#o();
  }
  #o() {
    this.#e ??= setTimeout(() => this.#a(), bt);
  }
  #a(t = !1) {
    if (clearTimeout(this.#e), this.#e = void 0, this.#s > 0 && this.#i()) {
      const r = this.#s;
      this.#s = 0, this.#t.push({ ...this.#n("warn", "log.dropped"), fields: { count: r } });
    }
    const e = this.#t.splice(0, A);
    e.length > 0 && this.#d(e, t), (this.#t.length > 0 || this.#s > 0) && this.#o();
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
  #h(t) {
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
  #l(t, e, r, n) {
    this.write(
      "error",
      "fetch.fail",
      { method: t, path: T(e), status: r },
      { trace: n ?? void 0 }
    );
  }
}
const Mt = /^[a-z][a-z0-9_]{0,31}$/, y = /* @__PURE__ */ new Map(), xt = {
  /** It returns a function that removes the action. */
  define(s, t) {
    if (!Mt.test(s)) throw new Error(`bad page action name ${s}`);
    if (y.has(s)) throw new Error(`the page action ${s} is already defined`);
    return y.set(s, t), () => {
      y.get(s) === t && y.delete(s);
    };
  },
  list() {
    return [...y].map(([s, { title: t, description: e, input: r }]) => ({
      name: s,
      title: t,
      description: e,
      input: r
    }));
  },
  /** Runs one action. The result has the shape that `onCall` of `chat.attach` returns. */
  async run(s, t) {
    const e = y.get(s);
    if (!e) throw new Error(`no page action ${s}`);
    return { output: await e.run(t), undo: e.undo?.bind(e) };
  }
};
class qt {
  protocol = q;
  #t;
  #r = /* @__PURE__ */ new Map();
  #s;
  #e = !1;
  constructor(t, e = {}) {
    this.#t = t, this.#s = e.data;
    const r = e.root ?? (typeof document > "u" ? null : document.documentElement);
    r && t.on("theme", (n) => G(n, r));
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
    const e = w();
    if (!e) return null;
    const r = async () => (await import("./records-y2o9dxEs.js")).recordsClient(e, t);
    return {
      list: async (n) => (await r()).list(n),
      get: async (n) => (await r()).get(n),
      add: async (n, i) => (await r()).add(n, i),
      change: async (n, i, o) => (await r()).change(n, i, o),
      remove: async (n, i) => (await r()).remove(n, i),
      aggregate: async (n) => (await r()).aggregate(n)
    };
  }
  async recordTypes() {
    const t = w();
    if (!t) throw new p("unavailable", "only an app page has records");
    return (await import("./records-y2o9dxEs.js")).recordTypes(t);
  }
  live(t) {
    const e = w();
    if (!e) return null;
    let r = !1, n;
    return import("./records-y2o9dxEs.js").then((i) => {
      r || (n = i.live(e, t));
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
        return new ot(e, this.#s);
      case "connectors":
        return new at(e);
      case "db":
        return new ct(e);
      case "ask":
        return new ht(e);
      case "downloads":
        return new gt(e);
      case "assets":
        return new pt(e);
      case "comments":
        return new ft(e);
      case "user":
        return new mt(e);
      case "chat":
        return new ut(e);
      case "log":
        return vt;
    }
    throw new p("not_declared", `unknown capability ${t}`);
  }
}
const St = {
  index: async (s) => (await import("./registry-CERLozQD.js").then((t) => t.r)).DataRegistry.of().data.index(s),
  rows: async (s, t) => (await import("./registry-CERLozQD.js").then((e) => e.r)).DataRegistry.of().data.rows(s, t)
};
function At(s = window, t = {}) {
  if (s.trebi) return s.trebi;
  H(s.document);
  const e = new K(s), r = new qt(e, { data: St, ...t });
  s.trebi = r;
  const n = w();
  n && new Tt(e, n, s).start(), e.connect().catch(() => {
  });
  const i = () => {
    s.document.documentElement.getAttribute("data-trebi-ready") !== "manual" && r.ready();
  };
  return s.document.readyState === "complete" ? i() : s.addEventListener("load", i, { once: !0 }), r;
}
typeof window < "u" && At();
export {
  K as B,
  qt as T,
  p as a,
  xt as b,
  H as c,
  w as d,
  x as f,
  At as i,
  vt as l
};
