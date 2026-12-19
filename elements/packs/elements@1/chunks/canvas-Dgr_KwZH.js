const z = (r) => Math.min(4, Math.max(0.05, r)), b = (...r) => r.every(Number.isFinite);
function y(r) {
  return Object.keys(r.boards ?? {}).filter((t) => {
    const e = r.boards[t];
    return !!e && b(e.x, e.y, e.w, e.h) && e.w > 0 && e.h > 0;
  });
}
function c(r) {
  const t = new Set(y(r)), e = [];
  for (const s of r.order ?? [])
    t.delete(s) && e.push(s);
  return e.concat([...t].sort());
}
function v(r) {
  const t = r.kind === "title1" ? 120 : 40, e = r.maxW && r.maxW > 0 ? r.maxW : t * 12;
  return { x: r.x, y: r.y, w: e, h: t * 1.4 };
}
function E(r, t) {
  const e = 22.799999999999997 / t;
  return { x: r.x, y: r.y - e, w: r.w, h: e };
}
const g = (r, t) => r.x < t.x + t.w && t.x < r.x + r.w && r.y < t.y + t.h && t.y < r.y + r.h;
function A(r, t, e) {
  const s = e ?? Object.values(r.notes ?? {}).filter((n) => b(n.x, n.y)).map(v), i = y(r), o = /* @__PURE__ */ new Set();
  for (const n of i) {
    const a = E(r.boards[n], t);
    (s.some((h) => g(a, h)) || i.some((h) => h !== n && g(a, r.boards[h]))) && o.add(n);
  }
  return o;
}
function B(r) {
  const t = y(r).map((n) => r.boards[n]);
  for (const n of Object.values(r.notes ?? {}))
    b(n.x, n.y) && t.push(v(n));
  if (t.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  const e = Math.min(...t.map((n) => n.x)), s = Math.min(...t.map((n) => n.y)), i = Math.max(...t.map((n) => n.x + n.w)), o = Math.max(...t.map((n) => n.y + n.h));
  return { x: e, y: s, w: i - e, h: o - s };
}
function M(r, t, e) {
  const s = { w: Math.max(1, t.w - 2 * e), h: Math.max(1, t.h - 2 * e) }, i = r.w > 0 && r.h > 0 ? z(Math.min(s.w / r.w, s.h / r.h)) : 1;
  return {
    x: (t.w - r.w * i) / 2 - r.x * i,
    y: (t.h - r.h * i) / 2 - r.y * i,
    zoom: i
  };
}
function P(r, t, e) {
  const s = z(r.zoom * t), i = (e.x - r.x) / r.zoom, o = (e.y - r.y) / r.zoom;
  return { x: e.x - i * s, y: e.y - o * s, zoom: s };
}
function O(r, t, e) {
  return { x: r.x + t, y: r.y + e, zoom: r.zoom };
}
function m(r, t) {
  return { x: t.x * r.zoom + r.x, y: t.y * r.zoom + r.y, w: t.w * r.zoom, h: t.h * r.zoom };
}
function R(r, t, e) {
  return c(r).filter((s) => {
    const i = m(t, r.boards[s]);
    return i.x < e.w && i.y < e.h && i.x + i.w > 0 && i.y + i.h > 0;
  });
}
function C(r, t, e) {
  return {
    x: e.w / 2 - (t.x + t.w / 2) * r.zoom,
    y: e.h / 2 - (t.y + t.h / 2) * r.zoom,
    zoom: r.zoom
  };
}
const w = 25;
function I(r, t) {
  const e = r.deltaMode === 1 ? 16 : r.deltaMode === 2 ? t : 1;
  if (r.ctrlKey || r.metaKey) {
    const s = Math.max(-w, Math.min(w, r.deltaY * e));
    return { zoom: Math.exp(-s * 0.01) };
  }
  return r.shiftKey && r.deltaX === 0 ? { dx: 0 - r.deltaY * e, dy: 0 } : { dx: 0 - r.deltaX * e, dy: 0 - r.deltaY * e };
}
function _(r, t, e) {
  const s = Math.min((t.w - 2 * e) / r.w, (t.h - 2 * e) / r.h);
  return Math.max(0.01, Math.min(1, Number.isFinite(s) ? s : 1));
}
function $(r, t, e) {
  let s;
  try {
    s = new URL(t, e);
  } catch {
    return null;
  }
  s.search = "", s.hash = "";
  const i = new URL("./", e).href;
  if (!s.href.startsWith(i)) return null;
  let o;
  try {
    o = s.href.slice(i.length).split("/").map(decodeURIComponent).join("/");
  } catch {
    return null;
  }
  return Object.hasOwn(r.boards ?? {}, o) ? o : null;
}
const L = (r) => r.title ?? "";
function T(r, t) {
  const e = { added: [], removed: [], moved: [], resized: [], renamed: [] }, s = r.boards ?? {}, i = t.boards ?? {};
  for (const o of Object.keys(i)) {
    const n = i[o], a = s[o];
    if (n) {
      if (!a) {
        e.added.push(o);
        continue;
      }
      (a.x !== n.x || a.y !== n.y) && e.moved.push(o), (a.w !== n.w || a.h !== n.h) && e.resized.push(o), L(a) !== L(n) && e.renamed.push(o);
    }
  }
  for (const o of Object.keys(s)) i[o] || e.removed.push(o);
  return e;
}
const U = 48, u = 1.25, k = 80, S = 120, D = 24, N = "trebi-artifact/1", j = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>', X = `
:host { display: block; position: relative; overflow: clip; height: 100%; color: var(--t-foreground); font: 13px/1.4 var(--t-font-sans); }
.vp { position: absolute; inset: 0; overflow: clip; outline: none; touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab;
	background-color: var(--t-background); background-image: radial-gradient(var(--t-border-strong) 1px, transparent 1px); background-size: 16px 16px; }
.vp.drag { cursor: grabbing; }
.sf { position: absolute; left: 0; top: 0; transform-origin: 0 0; --inv: 1; }
.bd { position: absolute; box-sizing: border-box; background: var(--t-panel); border: calc(1px * var(--inv)) solid var(--t-border); border-radius: calc(4px * var(--inv)); outline: none; }
.bd:focus-visible, .bd:focus { box-shadow: 0 0 0 calc(2px * var(--inv)) var(--t-primary); }
.lb { position: absolute; left: 0; bottom: 100%; max-width: 100%; margin-bottom: calc(6px * var(--inv)); font-size: calc(12px * var(--inv)); line-height: ${1.4}; color: var(--t-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.cd { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 8%; box-sizing: border-box; text-align: center; color: var(--t-muted-foreground); font-size: calc(14px * var(--inv)); overflow: hidden; }
.bd iframe { position: absolute; left: 0; top: 0; border: 0; background: #fff; pointer-events: none; border-radius: inherit; }
.bd.pd { border-style: dashed; }
.bd.pd .cd { color: var(--t-muted-foreground); }
iframe.ld { opacity: 0; }
.bd.ld .cd { flex-direction: column; gap: calc(10px * var(--inv)); }
:host([data-state="loading"]) .st::before, .bd.ld .cd::after, .ps.ld::after { content: ""; box-sizing: border-box; width: calc(20px * var(--inv, 1)); height: calc(20px * var(--inv, 1)); border: calc(2px * var(--inv, 1)) solid var(--t-border-strong); border-top-color: var(--t-primary); border-radius: 50%; animation: spin 0.8s linear infinite; }
.ps.ld::after { position: absolute; left: 50%; top: 50%; margin: -10px 0 0 -10px; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .st::before, .cd::after, .ps::after { animation-duration: 3s !important; } }
.pp { position: absolute; display: none; z-index: 1; transform: translate(-100%, -100%); font: inherit; font-size: calc(11px * var(--inv)); line-height: 1.3; padding: calc(1px * var(--inv)) calc(6px * var(--inv)); color: var(--t-foreground); background: var(--t-panel); border: calc(1px * var(--inv)) solid var(--t-border); border-radius: calc(4px * var(--inv)); cursor: pointer; }
.bd:hover + .pp, .bd:focus + .pp, .pp:hover, .pp:focus-visible { display: block; }
@media (hover: none) { .pp { display: block; } }
.pp.hd { display: none !important; }
.sh { position: absolute; inset: 0; z-index: 1; }
.nt { position: absolute; width: max-content; white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; color: var(--t-muted-foreground); font-size: 40px; line-height: 1.3; }
.nt.t1 { color: var(--t-foreground); font-size: 120px; font-weight: 600; line-height: 1.15; }
.zc { position: absolute; right: 12px; bottom: 12px; z-index: 2; display: flex; gap: 2px; align-items: center; padding: 2px; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: 6px; font-size: 11px; }
.zc button { font: inherit; color: var(--t-foreground); background: none; border: 0; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.zc button:hover { background: var(--t-accent); }
.zc button:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
.zc .fit { border-left: 1px solid var(--t-border); border-radius: 0 4px 4px 0; }
.zc output { padding: 2px 6px; min-width: 3.5em; text-align: center; color: var(--t-muted-foreground); font-variant-numeric: tabular-nums; }
.st { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 24px; text-align: center; color: var(--t-muted-foreground); }
:host([data-state="loading"]) .st, :host([data-state="empty"]) .st, :host([data-state="error"]) .st, :host([data-state="offline"]) .st { display: flex; }
:host([data-state="error"]) .st { color: var(--t-fail); }
:host(:not([data-state="ready"])) .zc, :host(:not([data-state="ready"])) .sf { display: none; }
.pl { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; background: var(--t-background); outline: none; }
.pl[hidden] { display: none; }
.pb { display: flex; align-items: center; gap: 4px; padding: 6px 8px; border-bottom: 1px solid var(--t-border); background: var(--t-panel); font-size: 12px; }
.pb button { font: inherit; color: var(--t-foreground); background: none; border: 0; border-radius: 4px; padding: 3px 8px; cursor: pointer; width: auto; }
.pb button:hover:not(:disabled) { background: var(--t-accent); }
.pb button:disabled { opacity: 0.4; cursor: default; }
.pb button:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
.pb .bk { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.pt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; padding-left: 8px; }
.pb .sp { flex: 1; }
.pb output { color: var(--t-muted-foreground); font-variant-numeric: tabular-nums; padding: 0 6px; white-space: nowrap; }
.ps { position: relative; flex: 1; overflow: hidden; }
.ps iframe { position: absolute; border: 0; background: #fff; transform-origin: 0 0; box-shadow: 0 1px 12px rgb(0 0 0 / 0.25); }
`;
class W {
  #a;
  #g;
  #r;
  #d;
  #u;
  #w;
  #p;
  #m;
  #Y;
  #K;
  #L;
  #o;
  #h;
  #b;
  #_;
  #$;
  #T;
  #Z = [];
  #s = null;
  /** A canvas.play of the host that came before the canvas loaded. */
  #k = null;
  /** The frames of the first sync after show() that did not load yet. null until that sync. */
  #c = null;
  #z = !1;
  #V = [];
  #E = null;
  #t = { boards: {} };
  #e = /* @__PURE__ */ new Map();
  #y = /* @__PURE__ */ new Map();
  #v = [];
  /** The note areas in world pixels, read from the layout. */
  #H = [];
  /** True until the notes are read while the viewer has a size. A hidden host has no layout. */
  #x = !0;
  /** The zoom of the last label check. 0 forces the next check. */
  #A = 0;
  #l = { x: 0, y: 0, zoom: 1 };
  #i = { w: 0, h: 0 };
  #U = !0;
  #B = null;
  #M = null;
  constructor(t, e = {}) {
    this.#a = t, this.#p = e.base ?? new URL(t.ownerDocument.baseURI), this.#m = e.host ?? null, this.#Y = e.maxFrames ?? 16, this.#K = e.minFrameWidth ?? 160, this.#g = t.shadowRoot ?? t.attachShadow({ mode: "open" });
    const s = t.ownerDocument, i = s.createElement("style");
    i.textContent = X, this.#r = l(s, "div", "vp"), this.#r.tabIndex = 0, this.#r.setAttribute("role", "application"), this.#r.setAttribute("aria-roledescription", "canvas"), this.#d = l(s, "div", "sf"), this.#u = l(s, "div", "st"), this.#r.append(this.#d, this.#u);
    const o = l(s, "div", "zc");
    this.#w = s.createElement("output"), this.#w.setAttribute("aria-live", "polite"), o.append(
      d(s, "−", "Zoom out", () => this.zoomBy(1 / u)),
      this.#w,
      d(s, "+", "Zoom in", () => this.zoomBy(u)),
      d(s, "Fit", "Show all boards", () => this.fit(), "fit"),
      d(s, "Play", "Play the boards", () => this.play())
    ), this.#o = l(s, "div", "pl"), this.#o.hidden = !0, this.#o.tabIndex = -1, this.#o.setAttribute("role", "region"), this.#o.setAttribute("aria-label", "Play");
    const n = l(s, "div", "pb"), a = d(s, "Back to the canvas", "Back to the canvas", () => this.stop(), "bk");
    a.title = "Back to the canvas (Esc)", a.insertAdjacentHTML("afterbegin", j), this.#b = l(s, "span", "pt"), this.#_ = s.createElement("output"), this.#$ = d(s, "‹", "Previous board", () => this.step(-1)), this.#T = d(s, "›", "Next board", () => this.step(1)), n.append(
      a,
      this.#b,
      l(s, "span", "sp"),
      this.#_,
      this.#$,
      this.#T,
      d(s, "↺", "Restart from the first board", () => this.restart())
    ), this.#h = l(s, "div", "ps"), this.#o.append(n, this.#h), this.#g.replaceChildren(i, this.#r, o, this.#o), this.#at(), this.#L = new ResizeObserver(() => {
      this.#R(), this.#O();
    }), this.#L.observe(this.#r), this.#L.observe(this.#h);
    const h = this.#m;
    h && this.#Z.push(
      h.on(
        "canvas.play",
        (p) => this.#rt(typeof p?.board == "string" ? p.board : void 0)
      ),
      h.on("canvas.stop", () => {
        this.#k = null, this.stop();
      })
    ), s.defaultView?.addEventListener("message", this.#Q), this.#n("loading");
  }
  get camera() {
    return { ...this.#l };
  }
  get title() {
    return this.#t.title ?? "";
  }
  get state() {
    return this.#a.getAttribute("data-state");
  }
  /** The board in Play, or null. */
  get playing() {
    return this.#s?.path ?? null;
  }
  /** Reads canvas.json from the base and shows it. */
  async load(t = "canvas.json") {
    this.#n("loading");
    let e;
    try {
      e = await fetch(new URL(t, this.#p));
    } catch (o) {
      o instanceof TypeError || navigator.onLine === !1 ? this.#n("offline", "You are offline") : this.#n("error", String(o));
      return;
    }
    const s = await e.text();
    let i = null;
    try {
      i = JSON.parse(s);
    } catch {
    }
    if (!e.ok) {
      const o = i?.error?.message;
      this.#n("error", o ?? `Could not read ${t} (${e.status})`);
      return;
    }
    if (i === null || typeof i != "object" || Array.isArray(i)) {
      this.#n("error", `${t} is not a canvas`);
      return;
    }
    this.show(i);
  }
  /** Shows a canvas. The camera fits all boards. */
  show(t) {
    this.#t = { ...t, boards: t.boards ?? {} }, this.#I(), this.#e.clear(), this.#y.clear(), this.#v = [], this.#x = !0, this.#A = 0, this.#c = null, this.#z = !1, this.#N();
    const e = this.#G(this.#t);
    for (const s of c(this.#t)) {
      const i = this.#J(s);
      e.push(i.el, i.play), this.#y.set(s, i.label), this.#e.set(s, i);
    }
    if (this.#d.replaceChildren(...e), this.#e.size === 0) {
      this.#n("empty", "This canvas has no artboards. Ask the owner to add one.");
      return;
    }
    this.#n("ready"), this.#R(), this.fit();
    for (const s of this.#e.keys()) this.#S(s);
  }
  /** Makes the note nodes of a doc. */
  #G(t) {
    const e = this.#a.ownerDocument, s = [];
    for (const i of Object.values(t.notes ?? {})) {
      if (!Number.isFinite(i.x) || !Number.isFinite(i.y) || typeof i.text != "string") continue;
      const o = l(e, "div", i.kind === "title1" ? "nt t1" : "nt");
      o.textContent = i.text, f(o, i.x, i.y), i.maxW && i.maxW > 0 && (o.style.maxWidth = `${i.maxW}px`), i.kind === "title1" && o.setAttribute("role", "heading"), s.push(o), this.#v.push({ el: o, spec: i });
    }
    return s;
  }
  /** Makes the nodes of one board of the current doc. */
  #J(t) {
    const e = this.#a.ownerDocument, s = this.#t.boards[t], i = s.title || t, o = l(e, "div", "bd");
    o.dataset.board = t, o.tabIndex = 0, o.setAttribute("role", "button"), o.setAttribute("aria-label", i), f(o, s.x, s.y, s.w, s.h);
    const n = l(e, "span", "lb");
    n.textContent = i;
    const a = l(e, "div", "cd");
    a.textContent = i, o.append(n, a, l(e, "div", "sh"));
    const h = d(e, "▶ Play", `Play from ${i}`, () => this.play(t), "pp");
    return h.tabIndex = -1, f(h, s.x + s.w, s.y), { path: t, spec: s, el: o, play: h, label: n, card: a, frame: null, placeholder: !1 };
  }
  /**
   * Applies a change of the files of the canvas: new boards show in place, a changed board
   * gets a new frame, and the camera stays. An error or an empty canvas loads again.
   */
  async apply(t) {
    if (this.state === "error" || this.state === "empty") {
      await this.load();
      return;
    }
    if (t.includes("canvas.json"))
      try {
        const e = await fetch(new URL("canvas.json", this.#p));
        if (e.ok) {
          const s = await e.json();
          s !== null && typeof s == "object" && !Array.isArray(s) && this.#it(s);
        }
      } catch {
      }
    for (const e of t) {
      const s = this.#e.get(e);
      if (s) {
        if (this.#s?.path === e) {
          this.#D(s, this.boardURL(e).href);
          continue;
        }
        if (s.placeholder) {
          await this.#S(e) && this.#f();
          continue;
        }
        this.#ot(s);
      }
    }
  }
  /** Merges a new doc into the view: the notes and the boards change in place, the camera stays. */
  #it(t) {
    const e = this.#e.size > 0, s = T(this.#t, t);
    for (const i of s.removed) {
      const o = this.#e.get(i);
      o && (o.frame?.remove(), o.el.remove(), o.play.remove(), this.#e.delete(i), this.#y.delete(i));
    }
    for (const i of this.#v) i.el.remove();
    this.#v = [], this.#t = { ...t, boards: t.boards ?? {} }, this.#d.prepend(...this.#G(this.#t));
    for (const i of c(this.#t)) {
      const o = this.#t.boards[i];
      let n = this.#e.get(i);
      if (!n) {
        n = this.#J(i), this.#e.set(i, n), this.#y.set(i, n.label), this.#d.append(n.el, n.play), this.#S(i);
        continue;
      }
      n.spec = o;
      const a = o.title || i;
      f(n.el, o.x, o.y, o.w, o.h), f(n.play, o.x + o.w, o.y), n.el.setAttribute("aria-label", a), n.play.setAttribute("aria-label", `Play from ${a}`), n.label.textContent = a, n.placeholder || (n.card.textContent = a), this.#s?.path === i && (this.#b.textContent = a, this.#O());
    }
    if (this.#x = !0, this.#i.w > 0 && this.#e.size > 0 && this.#tt(), !e && this.#e.size > 0) {
      this.#n("ready"), this.#R(), this.fit();
      return;
    }
    this.#n(this.#e.size === 0 ? "empty" : "ready"), this.#W();
  }
  /** Probes the file of a board. A 404 gives the placeholder class and the card text. */
  async #S(t) {
    const e = this.#e.get(t);
    if (!e) return !1;
    let s = !1;
    try {
      s = (await fetch(this.boardURL(t), { method: "HEAD" })).ok;
    } catch {
      s = !1;
    }
    const i = e.placeholder;
    return e.placeholder = !s, e.el.classList.toggle("pd", !s), s ? e.card.textContent = e.spec.title || e.path : (e.frame?.remove(), e.frame = null, e.el.classList.remove("ld"), e.card.textContent = "Not drawn yet"), i !== e.placeholder && this.#f(), s;
  }
  /** Makes a new frame for a board that changed. */
  #ot(t) {
    if (t.placeholder || !t.frame) return;
    const e = this.#j(t.spec, this.boardURL(t.path).href);
    e.tabIndex = -1, e.classList.add("ld"), t.el.classList.add("ld"), e.addEventListener(
      "load",
      () => {
        e.classList.remove("ld"), t.frame === e && t.el.classList.remove("ld");
      },
      { once: !0 }
    ), t.frame.remove(), t.el.insertBefore(e, t.el.lastChild), t.frame = e;
  }
  /** Shows all boards. */
  fit() {
    this.#U = !0, !(this.#i.w === 0 || this.#i.h === 0) && this.#C(M(B(this.#t), this.#i, U), !0);
  }
  /** Zooms by factor around a point of the view. The default point is the middle. */
  zoomBy(t, e = { x: this.#i.w / 2, y: this.#i.h / 2 }) {
    this.#C(P(this.#l, t, e));
  }
  panBy(t, e) {
    this.#C(O(this.#l, t, e));
  }
  /**
   * Starts Play at a board, or at the first board in order. During Play it moves to that board.
   * An unknown board, or a canvas that is not ready, does nothing.
   */
  play(t) {
    this.#P(t, !1, !1);
  }
  /** Ends Play. The camera stays, and the last board gets the focus. */
  stop() {
    const t = this.#s?.path;
    !this.#N() || t === void 0 || (this.#f(), this.#e.get(t)?.el.focus(), this.#m?.emit("canvas.close", void 0));
  }
  /** Moves Play to the next or the previous board. It does nothing at the ends. */
  step(t) {
    if (!this.#s) return;
    const e = c(this.#t), s = e[e.indexOf(this.#s.path) + t];
    s !== void 0 && this.play(s);
  }
  /** Shows the first board in a new frame, also when Play is on it. */
  restart() {
    this.#P(c(this.#t)[0], !1, !0);
  }
  /** Resolves when each frame of the first sync after show() loaded, or at the timeout. */
  framesLoaded(t = 3e3) {
    return this.#z ? Promise.resolve() : new Promise((e) => {
      const s = () => {
        clearTimeout(i), e();
      }, i = setTimeout(s, t);
      this.#V.push(s);
    });
  }
  boardURL(t) {
    return new URL(t.split("/").map(encodeURIComponent).join("/"), this.#p);
  }
  /** The paths of the boards that show a live frame now. */
  liveBoards() {
    return [...this.#e.values()].filter((t) => t.frame).map((t) => t.path);
  }
  destroy() {
    this.#I(), this.#L.disconnect();
    for (const t of this.#Z.splice(0)) t();
    this.#a.ownerDocument.defaultView?.removeEventListener("message", this.#Q), this.#N(), this.#g.replaceChildren();
  }
  #n(t, e = "") {
    if (this.#a.setAttribute("data-state", t), this.#a.setAttribute("aria-busy", String(t === "loading")), this.#u.textContent = e, t === "error" ? this.#u.setAttribute("role", "alert") : this.#u.removeAttribute("role"), t === "loading") return;
    t !== "ready" && (this.#c = /* @__PURE__ */ new Set(), this.#X());
    const s = this.#k;
    this.#k = null, s && this.#P(s.board, !0, !1);
  }
  #rt(t) {
    this.state === "loading" ? this.#k = { board: t } : this.#P(t, !0, !1);
  }
  /**
   * Shows a board in Play. A board that the host asked for and that is not on the canvas sends
   * canvas.close, so that the host clears its address.
   */
  #P(t, e, s) {
    const i = t ?? c(this.#t)[0], o = i === void 0 ? void 0 : this.#e.get(i);
    if (!o || this.state !== "ready") {
      if (!e) return;
      this.#s ? this.stop() : this.#m?.emit("canvas.close", void 0);
      return;
    }
    const n = !this.#s;
    (this.#s?.path !== o.path || s) && this.#D(o, this.boardURL(o.path).href);
    const a = c(this.#t), h = a.indexOf(o.path), p = o.spec.title || o.path;
    this.#b.textContent = p, this.#b.title = p, this.#_.value = `${h + 1} of ${a.length}`, this.#$.disabled = h <= 0, this.#T.disabled = h >= a.length - 1, n && (this.#o.hidden = !1, this.#f(), this.#O());
    const x = this.#g.activeElement;
    (!x || !this.#o.contains(x)) && this.#o.focus({ preventScroll: !0 }), this.#m?.emit("canvas.open", { board: o.path });
  }
  /** Puts a new frame with the URL in the stage, at the size of the board, and removes the old one. */
  #D(t, e) {
    const s = this.#j(t.spec, e);
    s.classList.add("ld"), this.#h.classList.add("ld"), s.addEventListener(
      "load",
      () => {
        s.classList.remove("ld"), this.#s?.frame === s && this.#h.classList.remove("ld");
      },
      { once: !0 }
    ), this.#s?.frame.remove(), this.#s = { path: t.path, frame: s }, this.#h.append(s), this.#O();
  }
  /** Hides the Play layer. Returns false when Play was not on. */
  #N() {
    return this.#s ? (this.#s.frame.remove(), this.#s = null, this.#h.classList.remove("ld"), this.#o.hidden = !0, !0) : !1;
  }
  /** Scales and centers the frame of Play in the stage. */
  #O() {
    const t = this.#s, e = t && this.#t.boards[t.path];
    if (!t || !e) return;
    const s = this.#h.getBoundingClientRect();
    if (s.width === 0 || s.height === 0) return;
    const i = _(e, { w: s.width, h: s.height }, D);
    t.frame.style.left = `${(s.width - e.w * i) / 2}px`, t.frame.style.top = `${(s.height - e.h * i) / 2}px`, t.frame.style.transform = `scale(${i})`;
  }
  #j(t, e) {
    const s = this.#a.ownerDocument.createElement("iframe");
    return s.setAttribute("sandbox", "allow-scripts"), s.setAttribute("referrerpolicy", "no-referrer"), s.title = t.title || "Board", s.width = String(t.w), s.height = String(t.h), s.src = e, s;
  }
  /** The events that board.js in the frame of Play posts. */
  #Q = (t) => {
    const e = this.#s, s = t.data;
    if (!e || t.source !== e.frame.contentWindow || s?.v !== N || s.type !== "event") return;
    const i = s.data;
    s.name === "canvas.close" ? this.stop() : s.name === "canvas.step" && (i?.by === 1 || i?.by === -1) ? this.step(i.by) : s.name === "canvas.link" && typeof i?.href == "string" && this.#nt(i.href);
  };
  /** A link in a board: a board moves Play, and another file of the bundle shows in the stage. */
  #nt(t) {
    const e = $(this.#t, t, this.#p);
    if (e) {
      this.play(e);
      return;
    }
    const s = this.#s && this.#e.get(this.#s.path);
    let i;
    try {
      i = new URL(t);
    } catch {
      return;
    }
    s && i.href.startsWith(new URL("./", this.#p).href) && this.#D(s, i.href);
  }
  #X() {
    if (!(this.#z || !this.#c || this.#c.size > 0)) {
      this.#z = !0;
      for (const t of this.#V.splice(0)) t();
    }
  }
  #q(t) {
    this.#c?.delete(t), this.#X();
  }
  #R() {
    const t = this.#r.getBoundingClientRect();
    t.width === 0 || t.height === 0 || (this.#x && this.#e.size > 0 && this.#tt(), !(t.width === this.#i.w && t.height === this.#i.h) && (this.#i = { w: t.width, h: t.height }, this.#U && this.#e.size > 0 ? this.fit() : this.#W()));
  }
  #C(t, e = !1) {
    e || (this.#U = !1), this.#l = t, this.#d.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.zoom})`, this.#d.style.setProperty("--inv", String(1 / t.zoom)), this.#r.style.backgroundPosition = `${t.x}px ${t.y}px`, this.#w.value = `${Math.round(t.zoom * 100)}%`, this.#et(t.zoom), e ? this.#f() : this.#W();
  }
  /** Reads the area of each note. The scale is a transform, so offsets are world pixels. */
  #tt() {
    this.#H = this.#v.map(
      ({ el: t, spec: e }) => t.offsetWidth > 0 ? { x: e.x, y: e.y, w: t.offsetWidth, h: t.offsetHeight } : v(e)
    ), this.#x = !1, this.#A = 0, this.#et(this.#l.zoom);
  }
  /** Hides each label that meets a note or another board. A pan keeps the zoom and costs nothing. */
  #et(t) {
    if (t === this.#A) return;
    this.#A = t;
    const e = A(this.#t, t, this.#x ? void 0 : this.#H);
    for (const [s, i] of this.#y)
      i.hidden = e.has(s), this.#e.get(s)?.play.classList.toggle("hd", i.hidden);
  }
  #W() {
    this.#I(), this.#B = setTimeout(() => this.#f(), S);
  }
  #I() {
    this.#B !== null && clearTimeout(this.#B), this.#B = null;
  }
  /**
   * Mounts a frame on each visible board that is wide enough, up to the limit, nearest the
   * middle first. During Play no board shows a frame.
   */
  #f() {
    this.#I();
    const t = this.#l, e = { x: this.#i.w / 2, y: this.#i.h / 2 }, s = (n) => {
      const a = m(t, this.#t.boards[n]);
      return Math.hypot(a.x + a.w / 2 - e.x, a.y + a.h / 2 - e.y);
    }, i = new Set(
      this.#s ? [] : R(this.#t, t, this.#i).filter((n) => this.#t.boards[n].w * t.zoom >= this.#K).sort((n, a) => s(n) - s(a)).slice(0, this.#Y)
    ), o = /* @__PURE__ */ new Set();
    for (const n of this.#e.values())
      if (i.has(n.path) && !n.frame && !n.placeholder) {
        const a = this.#j(n.spec, this.boardURL(n.path).href);
        a.tabIndex = -1, a.classList.add("ld"), n.el.classList.add("ld"), a.addEventListener(
          "load",
          () => {
            a.classList.remove("ld"), n.frame === a && n.el.classList.remove("ld"), this.#q(a);
          },
          { once: !0 }
        ), n.el.insertBefore(a, n.el.lastChild), n.frame = a, o.add(a);
      } else if (!i.has(n.path) && n.frame) {
        const a = n.frame;
        a.remove(), n.frame = null, n.el.classList.remove("ld"), this.#q(a);
      }
    this.#c === null && this.state === "ready" && (this.#c = o, this.#X());
  }
  #st(t) {
    const e = this.#r.getBoundingClientRect();
    return { x: t.clientX - e.left, y: t.clientY - e.top };
  }
  #F(t) {
    return (t instanceof Element ? t.closest("[data-board]") : null)?.dataset.board ?? null;
  }
  #at() {
    const t = this.#r;
    t.addEventListener(
      "wheel",
      (i) => {
        if (i.preventDefault(), this.#E && (i.ctrlKey || i.metaKey)) return;
        const o = I(i, this.#i.h);
        "zoom" in o ? this.zoomBy(o.zoom, this.#st(i)) : this.panBy(o.dx, o.dy);
      },
      { passive: !1 }
    ), t.addEventListener("gesturestart", (i) => {
      i.preventDefault(), this.#E = { scale: 1, at: this.#st(i) };
    }), t.addEventListener("gesturechange", (i) => {
      const o = this.#E, n = i.scale;
      !o || !(n > 0) || (i.preventDefault(), this.zoomBy(n / o.scale, o.at), o.scale = n);
    }), t.addEventListener("gestureend", () => {
      this.#E = null;
    });
    const e = this.#o;
    e.addEventListener(
      "wheel",
      (i) => {
        (i.ctrlKey || i.metaKey) && i.preventDefault();
      },
      { passive: !1 }
    ), e.addEventListener("gesturestart", (i) => i.preventDefault()), e.addEventListener("keydown", (i) => this.#lt(i)), t.addEventListener("pointerdown", (i) => {
      i.button === 0 && (this.#M = { id: i.pointerId, x: i.clientX, y: i.clientY, moved: !1 });
    }), t.addEventListener("pointermove", (i) => {
      const o = this.#M;
      if (!o || o.id !== i.pointerId) return;
      const n = i.clientX - o.x, a = i.clientY - o.y;
      !o.moved && Math.hypot(n, a) < 3 || (o.moved || (o.moved = !0, t.setPointerCapture(i.pointerId), t.classList.add("drag")), o.x = i.clientX, o.y = i.clientY, this.panBy(n, a));
    });
    const s = (i) => {
      this.#M?.id === i.pointerId && (this.#M = null, t.classList.remove("drag"), t.hasPointerCapture(i.pointerId) && t.releasePointerCapture(i.pointerId));
    };
    t.addEventListener("pointerup", s), t.addEventListener("pointercancel", s), t.addEventListener("dblclick", (i) => {
      const o = this.#F(i.target);
      o && this.play(o);
    }), t.addEventListener("keydown", (i) => this.#ht(i)), t.addEventListener("focusin", (i) => {
      t.scrollLeft = t.scrollTop = 0;
      const o = this.#F(i.target);
      if (!o || (this.#R(), this.#i.w === 0 || this.#i.h === 0)) return;
      const n = m(this.#l, this.#t.boards[o]);
      n.x >= 0 && n.y >= 0 && n.x + n.w <= this.#i.w && n.y + n.h <= this.#i.h || this.#C(C(this.#l, this.#t.boards[o], this.#i));
    });
  }
  #ht(t) {
    const e = t.shiftKey ? k * 5 : k, s = this.#F(t.target);
    let i = !0;
    t.key === "Enter" && s ? this.play(s) : t.key === "!" || t.code === "Digit1" && t.shiftKey ? this.fit() : t.key === "+" || t.key === "=" ? this.zoomBy(u) : t.key === "-" || t.key === "_" ? this.zoomBy(1 / u) : t.key === "ArrowLeft" ? this.panBy(e, 0) : t.key === "ArrowRight" ? this.panBy(-e, 0) : t.key === "ArrowUp" ? this.panBy(0, e) : t.key === "ArrowDown" ? this.panBy(0, -e) : i = !1, i && t.preventDefault();
  }
  /** The keys of Play. A key in the frame of a board does not come here: board.js posts it. */
  #lt(t) {
    if (t.key === "Escape") this.stop();
    else if (t.key === "ArrowLeft") this.step(-1);
    else if (t.key === "ArrowRight") this.step(1);
    else return;
    t.preventDefault();
  }
}
function l(r, t, e) {
  const s = r.createElement(t);
  return s.className = e, s;
}
function d(r, t, e, s, i = "") {
  const o = r.createElement("button");
  return o.type = "button", o.textContent = t, o.className = i, o.setAttribute("aria-label", e), o.title = e, o.addEventListener("click", s), o;
}
function f(r, t, e, s, i) {
  r.style.left = `${t}px`, r.style.top = `${e}px`, s !== void 0 && (r.style.width = `${s}px`), i !== void 0 && (r.style.height = `${i}px`);
}
if (typeof document < "u" && document.documentElement.hasAttribute("data-trebi-canvas")) {
  const r = document.getElementById("canvas");
  if (r)
    if (new URL(document.baseURI).searchParams.get("print") === "1")
      import("./print-kAV4FDha.js").then((t) => t.printCanvas(r, new URL(document.baseURI)));
    else {
      const t = new W(r, { host: window.trebi ?? null });
      window.trebi?.on("files.changed", (e) => {
        t.apply(e.paths);
      }), t.load().then(async () => {
        t.title && (document.title = t.title), await t.framesLoaded(), window.trebi?.ready();
      });
    }
}
export {
  W as C,
  c as b
};
