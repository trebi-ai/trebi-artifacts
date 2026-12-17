import { e as g, a as k, d as b, b as f, c as p, P as y } from "./chunks/protocol-Beqd64te.js";
class a extends Error {
  code;
  details;
  constructor(t, e, r) {
    super(e), this.name = "BridgeError", this.code = t, this.details = r;
  }
}
const w = "trebi.js/1", v = 3e3;
class E {
  #t;
  #o;
  #r;
  #e = /* @__PURE__ */ new Map();
  #s = /* @__PURE__ */ new Map();
  #h = /* @__PURE__ */ new Map();
  #a = null;
  #i = null;
  #c = null;
  #u = 0;
  constructor(t = window, e = {}) {
    this.#t = t, this.#o = e.runtime ?? w, this.#r = e.helloEveryMs ?? 250, t.addEventListener("message", this.#l);
  }
  /** The ready frame, or null before the handshake ends. */
  get ready() {
    return this.#a;
  }
  /** Sends hello until the host answers ready. Fails with no_host when nobody answers. */
  connect(t = v) {
    return this.#a ? Promise.resolve(this.#a) : (this.#i ??= this.#m(t).finally(() => {
      this.#i = null;
    }), this.#i);
  }
  async request(t, e = {}) {
    await this.connect();
    const r = `r${++this.#u}`;
    return new Promise((s, n) => {
      let c;
      const i = () => d(e.signal?.reason ?? new DOMException("Aborted", "AbortError")), h = () => {
        clearTimeout(c), e.signal?.removeEventListener("abort", i), this.#e.delete(r);
      }, d = (l) => {
        this.#e.has(r) && (h(), this.#n(f(r)), n(l));
      };
      if (e.signal?.aborted) {
        n(e.signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      this.#e.set(r, { resolve: (l) => s(l), reject: n, done: h }), e.signal?.addEventListener("abort", i), e.timeoutMs !== void 0 && (c = setTimeout(
        () => d(new a("timeout", `no answer in ${e.timeoutMs} ms`)),
        e.timeoutMs
      )), this.#n(g(t, r), e.transfer);
    });
  }
  /** Listens to an event of the host. It returns a function that stops the listener. */
  on(t, e) {
    const r = this.#s.get(t) ?? /* @__PURE__ */ new Set();
    return r.add(e), this.#s.set(t, r), () => r.delete(e);
  }
  /** The newest data of an event, or undefined when none came. */
  last(t) {
    return this.#h.get(t);
  }
  /** Tells the host about the page. Nobody answers an event. */
  emit(t, e) {
    this.#t.parent !== this.#t && this.#n(k(t, e));
  }
  close() {
    this.#t.removeEventListener("message", this.#l);
    for (const t of [...this.#e.values()])
      t.done(), t.reject(new a("no_host", "the bridge is closed"));
  }
  #m(t) {
    return this.#t.parent === this.#t ? Promise.reject(new a("no_host", "the page has no host")) : new Promise((e, r) => {
      const s = () => this.#n(p(this.#o)), n = setInterval(s, this.#r), c = setTimeout(() => {
        i(), r(new a("no_host", "the host did not answer"));
      }, t), i = () => {
        clearInterval(n), clearTimeout(c), this.#c = null;
      };
      this.#c = (h) => {
        i(), e(h);
      }, s();
    });
  }
  #n(t, e) {
    this.#t.parent.postMessage(t, "*", e);
  }
  #l = (t) => {
    if (t.source !== this.#t.parent) return;
    const e = b(t.data);
    if (e)
      switch (e.type) {
        case "ready":
          this.#a = e, this.#c?.(e);
          return;
        case "response":
          this.#d(e.id, (r) => r.resolve(e.result));
          return;
        case "error":
          this.#d(
            e.id,
            (r) => r.reject(new a(e.error.code, e.error.message, e.error.details))
          );
          return;
        case "event":
          this.#h.set(e.name, e.data);
          for (const r of this.#s.get(e.name) ?? []) r(e.data);
          return;
      }
  };
  #d(t, e) {
    const r = this.#e.get(t);
    r && (r.done(), e(r));
  }
}
const x = {
  index: () => Promise.reject(new Error("the data reader is not loaded")),
  rows: () => Promise.reject(new Error("the data reader is not loaded"))
};
class M {
  constructor(t, e = x) {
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
class q {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  call(t, e, r, s) {
    return this.bridge.request({
      capability: "connectors",
      method: "call",
      args: { connection: t, operation: e, input: r, save_as: s?.saveAs, display: s?.display }
    });
  }
}
class B {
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
  put(t, e, r, s) {
    return this.bridge.request({
      capability: "db",
      method: "put",
      args: { collection: t, key: e, doc: r, if_revision: s }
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
class T {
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
class _ {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async save(t, e, r = "application/octet-stream") {
    const s = typeof e == "string" ? new TextEncoder().encode(e) : new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    await this.bridge.request({
      capability: "downloads",
      method: "save",
      args: { name: t, mime: r, content_base64: m(s) }
    });
  }
}
class A {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  async put(t, e, r = "application/octet-stream") {
    const s = new Uint8Array(e instanceof Blob ? await e.arrayBuffer() : e);
    return (await this.bridge.request({
      capability: "assets",
      method: "put",
      args: { name: t, mime: r, content_base64: m(s) }
    })).path;
  }
  async list() {
    return (await this.bridge.request({
      capability: "assets",
      method: "list"
    })).assets;
  }
}
class D {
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
class C {
  constructor(t) {
    this.bridge = t;
  }
  bridge;
  get() {
    return this.bridge.request({ capability: "user", method: "get" });
  }
}
function m(o) {
  let t = "";
  for (let e = 0; e < o.length; e += 32768)
    t += String.fromCharCode(...o.subarray(e, e + 32768));
  return btoa(t);
}
const I = ':root{--t-radius: 8px;--t-font-sans: "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif;--t-font-mono: ui-monospace, "SF Mono", Menlo, monospace}:root,:root[data-theme=dark]{color-scheme:dark;--t-background: oklch(.158 .007 258.4);--t-foreground: oklch(.944 .01 252.8);--t-panel: oklch(.19 .009 255.6);--t-muted: oklch(.216 .013 258.4);--t-muted-foreground: oklch(.668 .026 254);--t-text-faint: oklch(.61 .024 255);--t-accent: oklch(.246 .015 256.8);--t-accent-soft: oklch(.67 .174 270.6 / .2);--t-primary: oklch(.67 .174 270.6);--t-primary-foreground: oklch(.158 .007 258.4);--t-border: oklch(.237 .015 256.8);--t-border-strong: oklch(.282 .019 254.8);--t-border-soft: oklch(.198 .012 256.8);--t-run: oklch(.72 .15 235);--t-ok: oklch(.779 .165 157.3);--t-wait: oklch(.785 .146 73.8);--t-fail: oklch(.663 .193 22.3);--t-idle: oklch(.459 .025 252.7);--t-overlay-shadow: 0 8px 24px oklch(0 0 0 / .502);--t-chart-1: oklch(.7 .17 270);--t-chart-2: oklch(.8 .15 160);--t-chart-3: oklch(.72 .15 235);--t-chart-4: oklch(.82 .14 75);--t-chart-5: oklch(.68 .19 22);--t-chart-6: oklch(.8 .1 210);--t-chart-7: oklch(.7 .17 320);--t-chart-8: oklch(.82 .12 120)}:root[data-theme=light]{color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}@media(prefers-color-scheme:light){:root:not([data-theme=dark]){color-scheme:light;--t-background: oklch(.979 .003 264.5);--t-foreground: oklch(.206 .019 252.1);--t-panel: oklch(1 0 89.9);--t-muted: oklch(.963 .005 258.3);--t-muted-foreground: oklch(.505 .027 252.4);--t-text-faint: oklch(.54 .023 252.6);--t-accent: oklch(.933 .007 260.7);--t-accent-soft: oklch(.526 .199 268 / .133);--t-primary: oklch(.526 .199 268);--t-primary-foreground: oklch(1 0 89.9);--t-border: oklch(.941 .008 253.9);--t-border-strong: oklch(.911 .011 256.7);--t-border-soft: oklch(.955 .006 256);--t-run: oklch(.6 .16 240);--t-ok: oklch(.622 .133 162.3);--t-wait: oklch(.605 .135 65.7);--t-fail: oklch(.589 .197 22.3);--t-idle: oklch(.717 .021 250.5);--t-overlay-shadow: 0 8px 24px oklch(.208 .04 265.8 / .122);--t-chart-1: oklch(.52 .2 268);--t-chart-2: oklch(.62 .14 160);--t-chart-3: oklch(.55 .16 240);--t-chart-4: oklch(.64 .14 75);--t-chart-5: oklch(.57 .2 22);--t-chart-6: oklch(.62 .11 210);--t-chart-7: oklch(.55 .19 320);--t-chart-8: oklch(.63 .14 120)}}';
function L(o, t = document.documentElement) {
  t.dataset.theme = o.mode, t.style.colorScheme = o.mode;
}
const u = "trebi-defaults";
function P(o = document) {
  if (o.getElementById(u)) return;
  const t = o.createElement("style");
  t.id = u, t.textContent = I, o.head.prepend(t);
}
class S {
  protocol = y;
  #t;
  #o = /* @__PURE__ */ new Map();
  #r;
  #e = !1;
  constructor(t, e = {}) {
    this.#t = t, this.#r = e.data;
    const r = e.root ?? (typeof document > "u" ? null : document.documentElement);
    r && t.on("theme", (s) => L(s, r));
  }
  async use(t) {
    let e = [];
    try {
      e = (await this.#t.connect()).capabilities;
    } catch (s) {
      if (!(s instanceof a) || s.code !== "no_host") throw s;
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
  #s(t) {
    const e = this.#t;
    switch (t) {
      case "data":
        return new M(e, this.#r);
      case "connectors":
        return new q(e);
      case "db":
        return new B(e);
      case "ask":
        return new T(e);
      case "downloads":
        return new _(e);
      case "assets":
        return new A(e);
      case "comments":
        return new D(e);
      case "user":
        return new C(e);
    }
    throw new a("not_declared", `unknown capability ${t}`);
  }
}
const O = {
  index: async (o) => (await import("./chunks/registry-BWO-glrF.js").then((t) => t.r)).DataRegistry.of().data.index(o),
  rows: async (o, t) => (await import("./chunks/registry-BWO-glrF.js").then((e) => e.r)).DataRegistry.of().data.rows(o, t)
};
function R(o = window, t = {}) {
  if (o.trebi) return o.trebi;
  P(o.document);
  const e = new E(o), r = new S(e, { data: O, ...t });
  o.trebi = r, e.connect().catch(() => {
  });
  const s = () => {
    o.document.documentElement.getAttribute("data-trebi-ready") !== "manual" && r.ready();
  };
  return o.document.readyState === "complete" ? s() : o.addEventListener("load", s, { once: !0 }), r;
}
typeof window < "u" && R();
export {
  E as Bridge,
  a as BridgeError,
  S as TrebiRuntime,
  R as install
};
