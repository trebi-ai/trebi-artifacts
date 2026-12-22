import { e as x, a as T, b as A, c as B, d as q, P as y } from "./protocol-DTzXjIEl.js";
const D = ':root{--t-radius: 8px;--t-font-sans: "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif;--t-font-mono: ui-monospace, "SF Mono", Menlo, monospace}:root,:root[data-theme=dark]{color-scheme:dark;--t-background: oklch(.158 .007 258.4);--t-foreground: oklch(.944 .01 252.8);--t-panel: oklch(.19 .009 255.6);--t-muted: oklch(.216 .013 258.4);--t-muted-foreground: oklch(.668 .026 254);--t-text-faint: oklch(.61 .024 255);--t-accent: oklch(.246 .015 256.8);--t-accent-soft: oklch(.67 .174 270.6 / .2);--t-primary: oklch(.67 .174 270.6);--t-primary-foreground: oklch(.158 .007 258.4);--t-border: oklch(.237 .015 256.8);--t-border-strong: oklch(.282 .019 254.8);--t-border-soft: oklch(.198 .012 256.8);--t-run: oklch(.72 .15 235);--t-ok: oklch(.779 .165 157.3);--t-wait: oklch(.785 .146 73.8);--t-fail: oklch(.663 .193 22.3);--t-idle: oklch(.459 .025 252.7);--t-overlay-shadow: 0 8px 24px oklch(0 0 0 / .502);--t-chart-1: oklch(.7 .17 270);--t-chart-2: oklch(.8 .15 160);--t-chart-3: oklch(.72 .15 235);--t-chart-4: oklch(.82 .14 75);--t-chart-5: oklch(.68 .19 22);--t-chart-6: oklch(.8 .1 210);--t-chart-7: oklch(.7 .17 320);--t-chart-8: oklch(.82 .12 120)}:root[data-theme=light]{color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}@media(prefers-color-scheme:light){:root:not([data-theme=dark]){color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}}';
function C(s, t = document.documentElement) {
  t.dataset.theme = s.mode, t.style.colorScheme = s.mode;
}
const k = "trebi-defaults";
function L(s = document) {
  if (s.getElementById(k)) return;
  const t = s.createElement("style");
  t.id = k, t.textContent = D, s.head.prepend(t);
}
class u extends Error {
  code;
  details;
  constructor(t, e, r) {
    super(e), this.name = "BridgeError", this.code = t, this.details = r;
  }
}
const O = "trebi.js/1", S = 3e3;
class P {
  #t;
  #o;
  #r;
  #e;
  #s = /* @__PURE__ */ new Map();
  #n = /* @__PURE__ */ new Map();
  #c = /* @__PURE__ */ new Map();
  #a = null;
  #i = null;
  #h = 0;
  constructor(t = window, e = {}) {
    this.#t = t, this.#o = e.runtime ?? O, this.#r = e.helloEveryMs ?? 250;
    const r = b();
    this.#e = r ? new $(r) : new R(t, this.#u, this.#g);
  }
  /** The ready frame, or null before the handshake ends. */
  get ready() {
    return this.#a;
  }
  /** Sends hello until the host answers ready. Fails with no_host when nobody answers. */
  connect(t = S) {
    return this.#a ? Promise.resolve(this.#a) : (this.#i ??= this.#d(t).then((e) => (this.#a = e, e)).finally(() => {
      this.#i = null;
    }), this.#i);
  }
  /** An error frame of the host refuses the page. Its error is then the failure of the handshake. */
  async #d(t) {
    const e = await this.#e.hello(x(this.#o), {
      timeoutMs: t,
      everyMs: this.#r
    });
    if (e.type !== "ready") throw new u(e.error.code, e.error.message, e.error.details);
    return e;
  }
  async request(t, e = {}) {
    await this.connect();
    const r = `r${++this.#h}`;
    return new Promise((o, n) => {
      let i;
      const c = new AbortController(), g = () => l(e.signal?.reason ?? new DOMException("Aborted", "AbortError")), m = () => {
        clearTimeout(i), e.signal?.removeEventListener("abort", g), this.#s.delete(r);
      }, l = (a) => {
        this.#s.has(r) && (m(), c.abort(), this.#e.post(B(r)), n(a));
      };
      if (e.signal?.aborted) {
        n(e.signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      this.#s.set(r, { resolve: (a) => o(a), reject: n, done: m }), e.signal?.addEventListener("abort", g), e.timeoutMs !== void 0 && (i = setTimeout(
        () => l(new u("timeout", `no answer in ${e.timeoutMs} ms`)),
        e.timeoutMs
      )), this.#e.send(T(t, r), { transfer: e.transfer, signal: c.signal }).then(
        (a) => this.#m(a),
        (a) => this.#l(r, (h) => h.reject(a))
      );
    });
  }
  /** Listens to an event of the host. It returns a function that stops the listener. */
  on(t, e) {
    const r = this.#n.get(t) ?? /* @__PURE__ */ new Set();
    return r.add(e), this.#n.set(t, r), () => r.delete(e);
  }
  /** The newest data of an event, or undefined when none came. */
  last(t) {
    return this.#c.get(t);
  }
  /** Tells the host about the page. Nobody answers an event. */
  emit(t, e) {
    this.#t.parent !== this.#t && this.#e.post(A(t, e));
  }
  close() {
    this.#e.close();
    for (const t of [...this.#s.values()])
      t.done(), t.reject(new u("no_host", "the bridge is closed"));
  }
  #u = (t) => {
    this.#a = t;
  };
  #g = (t, e) => {
    this.#c.set(t, e);
    for (const r of this.#n.get(t) ?? []) r(e);
  };
  #m(t) {
    this.#l(t.id, (e) => {
      t.type === "response" ? e.resolve(t.result) : e.reject(new u(t.error.code, t.error.message, t.error.details));
    });
  }
  #l(t, e) {
    const r = this.#s.get(t);
    r && (r.done(), e(r));
  }
}
class R {
  #t;
  #o;
  #r;
  // Ends each request that the host did not answer yet, by id.
  #e = /* @__PURE__ */ new Map();
  #s = null;
  constructor(t, e, r) {
    this.#t = t, this.#o = e, this.#r = r, t.addEventListener("message", this.#n);
  }
  hello(t, { timeoutMs: e, everyMs: r }) {
    return this.#t.parent === this.#t ? Promise.reject(new u("no_host", "the page has no host")) : new Promise((o, n) => {
      const i = setInterval(() => this.post(t), r), c = setTimeout(() => {
        g(), n(new u("no_host", "the host did not answer"));
      }, e), g = () => {
        clearInterval(i), clearTimeout(c), this.#s = null;
      };
      this.#s = (m) => {
        g(), o(m);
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
    this.#t.removeEventListener("message", this.#n), this.#e.clear();
  }
  #n = (t) => {
    if (t.source !== this.#t.parent) return;
    const e = q(t.data);
    if (e)
      switch (e.type) {
        case "ready":
          this.#o(e), this.#s?.(e);
          return;
        case "response":
        case "error": {
          const r = this.#e.get(e.id);
          this.#e.delete(e.id), r?.(e);
          return;
        }
        case "event":
          this.#r(e.name, e.data);
      }
  };
}
function d(s) {
  return typeof s == "object" && s !== null;
}
function f(s) {
  return typeof s == "string" ? s : "";
}
function v(s, t) {
  const e = d(t) && d(t.error) ? t.error : {}, r = f(e.code) || (s === 401 ? "unauthorized" : s === 429 ? "rate_limited" : "unavailable"), o = f(e.message) || (s === 0 ? "The call did not reach the app." : `the bridge answered ${s}`), n = d(e.details) ? e.details : void 0;
  return n ? { code: r, message: o, details: n } : { code: r, message: o };
}
function p(s, { code: t, message: e, details: r }) {
  return {
    v: y,
    type: "error",
    id: s,
    error: r ? { code: t, message: e, details: r } : { code: t, message: e }
  };
}
const E = 64 * 1024 * 1024, j = 3, _ = 6e4;
function U(s) {
  const t = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(s.length * 3 / 4) - t);
}
function I(s) {
  if (typeof s != "string") return "download";
  const t = (s.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^\.*$/.test(t) ? "download" : t;
}
function N(s, t) {
  const { id: e } = s, r = (a, h, w) => p(e, w ? { code: a, message: h, details: w } : { code: a, message: h });
  if (s.method !== "save") return r("invalid", `downloads has no method ${s.method}`);
  const o = d(s.args) ? s.args : {}, n = typeof o.content_base64 == "string" ? o.content_base64 : null;
  if (n === null)
    return r("invalid", "content_base64 is required", {
      fields: [{ field: "content_base64", message: "is required" }]
    });
  if (U(n) > E)
    return r("too_large", "the file is over 64 MiB", { what: "download", limit: E });
  let i;
  try {
    const a = atob(n);
    i = new Uint8Array(a.length);
    for (let h = 0; h < a.length; h++) i[h] = a.charCodeAt(h);
  } catch {
    return r("invalid", "content_base64 is not valid");
  }
  const c = Date.now();
  for (; t.length > 0 && c - (t[0] ?? c) >= _; ) t.shift();
  if (t.length >= j)
    return r("rate_limited", "this page saves too many files; wait a minute", {
      retry_after_ms: _ - (c - (t[0] ?? c))
    });
  t.push(c);
  const g = typeof o.mime == "string" ? o.mime : "application/octet-stream", m = URL.createObjectURL(new Blob([i.buffer], { type: g })), l = document.createElement("a");
  return l.href = m, l.download = I(o.name), document.body.appendChild(l), l.click(), l.remove(), setTimeout(() => URL.revokeObjectURL(m), 1e3), { v: y, type: "response", id: e, result: { name: l.download, bytes: i.length } };
}
class $ {
  #t;
  // When each save of the last minute started.
  #o = [];
  // base is /apps/<name>/.
  constructor(t) {
    this.#t = `${t}_trebi/bridge`;
  }
  async hello(t) {
    const { status: e, body: r } = await this.#r({ hello: t });
    return e === 200 && d(r) && r.type === "ready" ? r : p("", v(e, r));
  }
  async send(t, { signal: e }) {
    if (t.capability === "downloads") return N(t, this.#o);
    const { status: r, body: o } = await this.#r({ request: t }, e);
    if (r === 202) {
      const n = d(o) && d(o.error) ? o.error : {};
      return p(t.id, {
        code: "held",
        message: f(n.message) || "The call is held.",
        ...d(o) ? { details: o } : {}
      });
    }
    return r === 200 && d(o) && o.type === "response" ? o : p(t.id, v(r, o));
  }
  post() {
  }
  close() {
  }
  /** Posts one call. Status 0 means that the route did not answer. */
  async #r(t, e) {
    try {
      const r = await fetch(this.#t, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(t),
        signal: e
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    } catch {
      return { status: 0, body: null };
    }
  }
}
const W = /^\/apps\/[a-z0-9][a-z0-9-]*\//;
function b() {
  return typeof location > "u" ? null : W.exec(location.pathname)?.[0] ?? null;
}
const z = {
  index: () => Promise.reject(new Error("the data reader is not loaded")),
  rows: () => Promise.reject(new Error("the data reader is not loaded"))
};
class F {
  constructor(t, e = z) {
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
class V {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  call(t, e, r, o) {
    return this.bridge.request({
      capability: "connectors",
      method: "call",
      args: { connection: t, operation: e, input: r, save_as: o?.saveAs, display: o?.display }
    });
  }
}
class G {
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
  put(t, e, r, o) {
    return this.bridge.request({
      capability: "db",
      method: "put",
      args: { collection: t, key: e, doc: r, if_revision: o }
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
class H {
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
class J {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async save(t, e, r = "application/octet-stream") {
    const o = typeof e == "string" ? new TextEncoder().encode(e) : new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    await this.bridge.request({
      capability: "downloads",
      method: "save",
      args: { name: t, mime: r, content_base64: M(o) }
    });
  }
}
class X {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async put(t, e, r = "application/octet-stream") {
    const o = new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    return (await this.bridge.request({
      capability: "assets",
      method: "put",
      args: { name: t, mime: r, content_base64: M(o) }
    })).path;
  }
  async list() {
    return (await this.bridge.request({
      capability: "assets",
      method: "list"
    })).assets;
  }
}
class Y {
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
class K {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  get() {
    return this.bridge.request({ capability: "user", method: "get" });
  }
}
function M(s) {
  let t = "";
  for (let e = 0; e < s.length; e += 32768)
    t += String.fromCharCode(...s.subarray(e, e + 32768));
  return btoa(t);
}
class Q {
  protocol = y;
  #t;
  #o = /* @__PURE__ */ new Map();
  #r;
  #e = !1;
  constructor(t, e = {}) {
    this.#t = t, this.#r = e.data;
    const r = e.root ?? (typeof document > "u" ? null : document.documentElement);
    r && t.on("theme", (o) => C(o, r));
  }
  async use(t) {
    let e = [];
    try {
      e = (await this.#t.connect()).capabilities;
    } catch (o) {
      if (!(o instanceof u) || o.code !== "no_host") throw o;
      if (t !== "data" || !this.#r) return null;
      e = ["data"];
    }
    if (!e.includes(t)) return null;
    let r = this.#o.get(t);
    return r || (r = this.#s(t), this.#o.set(t, r)), r;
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
    const e = b();
    if (!e) return null;
    const r = async () => (await import("./records-BOxQJtJa.js")).recordsClient(e, t);
    return {
      list: async (o) => (await r()).list(o),
      get: async (o) => (await r()).get(o),
      add: async (o, n) => (await r()).add(o, n),
      change: async (o, n, i) => (await r()).change(o, n, i),
      remove: async (o, n) => (await r()).remove(o, n),
      aggregate: async (o) => (await r()).aggregate(o)
    };
  }
  async recordTypes() {
    const t = b();
    if (!t) throw new u("unavailable", "only an app page has records");
    return (await import("./records-BOxQJtJa.js")).recordTypes(t);
  }
  live(t) {
    const e = b();
    if (!e) return null;
    let r = !1, o;
    return import("./records-BOxQJtJa.js").then((n) => {
      r || (o = n.live(e, t));
    }), {
      close() {
        r = !0, o?.close();
      }
    };
  }
  #s(t) {
    const e = this.#t;
    switch (t) {
      case "data":
        return new F(e, this.#r);
      case "connectors":
        return new V(e);
      case "db":
        return new G(e);
      case "ask":
        return new H(e);
      case "downloads":
        return new J(e);
      case "assets":
        return new X(e);
      case "comments":
        return new Y(e);
      case "user":
        return new K(e);
    }
    throw new u("not_declared", `unknown capability ${t}`);
  }
}
const Z = {
  index: async (s) => (await import("./registry-BWO-glrF.js").then((t) => t.r)).DataRegistry.of().data.index(s),
  rows: async (s, t) => (await import("./registry-BWO-glrF.js").then((e) => e.r)).DataRegistry.of().data.rows(s, t)
};
function tt(s = window, t = {}) {
  if (s.trebi) return s.trebi;
  L(s.document);
  const e = new P(s), r = new Q(e, { data: Z, ...t });
  s.trebi = r, e.connect().catch(() => {
  });
  const o = () => {
    s.document.documentElement.getAttribute("data-trebi-ready") !== "manual" && r.ready();
  };
  return s.document.readyState === "complete" ? o() : s.addEventListener("load", o, { once: !0 }), r;
}
typeof window < "u" && tt();
export {
  P as B,
  Q as T,
  u as a,
  L as b,
  v as f,
  tt as i
};
