import { b as v, i as g } from "./canvas-Yh7p5MAG.js";
const m = (r, t) => ({
  x: (t.x - r.x) / r.zoom,
  y: (t.y - r.y) / r.zoom
});
function x(r, t) {
  let e = null, i = Number.POSITIVE_INFINITY;
  for (const n of v(r)) {
    const o = r.boards[n], s = Math.hypot(
      Math.max(o.x - t.x, t.x - o.x - o.w, 0),
      Math.max(o.y - t.y, t.y - o.y - o.h, 0)
    );
    s < i && (e = n, i = s);
  }
  return e;
}
function w(r, t) {
  let e = null, i = 0;
  for (const n of v(r)) {
    const o = r.boards[n], s = Math.max(t.x, o.x), a = Math.max(t.y, o.y), c = Math.min(t.x + t.w, o.x + o.w), h = Math.min(t.y + t.h, o.y + o.h);
    c <= s || h <= a || (c - s) * (h - a) <= i || (i = (c - s) * (h - a), e = { board: n, box: { x: s - o.x, y: a - o.y, w: c - s, h: h - a } });
  }
  return e;
}
const M = "trebi-artifact/1", $ = `
.pn { position: absolute; z-index: 2; box-sizing: border-box; width: calc(20px * var(--inv)); height: calc(20px * var(--inv)); margin: calc(-10px * var(--inv)) 0 0 calc(-10px * var(--inv)); border-radius: 50%; background: var(--t-primary); color: var(--t-primary-foreground); font: 700 calc(11px * var(--inv))/calc(20px * var(--inv)) var(--t-font-sans); text-align: center; pointer-events: none; }
.pn.done { background: var(--t-muted-foreground); }
.hb { position: absolute; z-index: 2; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-primary); border-radius: calc(4px * var(--inv)); pointer-events: none; }
.rb { position: absolute; z-index: 3; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-wait, #e9a21a); border-radius: calc(4px * var(--inv)); background: color-mix(in oklch, var(--t-wait, #e9a21a) 12%, transparent); pointer-events: none; }
.ht { position: absolute; left: 50%; bottom: 12px; z-index: 2; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: var(--t-foreground); color: var(--t-background); font-size: 12px; white-space: nowrap; pointer-events: none; }
.ht[hidden] { display: none; }
:host([data-comment]) .lb { pointer-events: auto; }
:host([data-comment]) .vp { cursor: crosshair; }
.pt { position: absolute; z-index: 2; transform: translate(-50%, 0); margin-top: calc(11px * var(--inv)); padding: calc(1px * var(--inv)) calc(5px * var(--inv)); border-radius: calc(999px * var(--inv)); background: var(--t-panel); color: var(--t-foreground); font: 600 calc(10px * var(--inv))/1.3 var(--t-font-sans); white-space: nowrap; pointer-events: none; }
`, d = (r, t, e) => r.contentWindow?.postMessage(
  { v: M, type: "event", name: t, ...e === void 0 ? {} : { data: e } },
  "*"
), k = (r) => ({
  x: Math.round(r.x),
  y: Math.round(r.y),
  w: Math.round(r.w),
  h: Math.round(r.h)
}), b = (r) => r.state === "resolved" || r.match?.status === "missing";
function y(r, t) {
  const e = r.createElement("div");
  return e.className = "rb", e.style.cssText = `left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px`, e;
}
class S {
  #d;
  #h;
  #e;
  #n;
  #t;
  #r;
  #o = !1;
  /** The pins of each board, by the path of the board. */
  #s = /* @__PURE__ */ new Map();
  /** The pins of canvas positions, which are on no board. */
  #f = [];
  #l = null;
  #a;
  #c = null;
  /** The frame of the board that got the last probe: it hides its loupe when the pointer leaves. */
  #p = null;
  /** The region that waits for the answer of the frame of its board. */
  #u = null;
  /** The pick of the stage in Play that waits for the copy of the DOM of the board. */
  #m = null;
  constructor(t, e, i) {
    this.#d = t, this.#h = e, this.#e = i, this.#n = t.shadowRoot, this.#t = this.#n.querySelector(".vp"), this.#r = this.#n.querySelector(".sf");
    const n = t.ownerDocument, o = n.createElement("style");
    o.textContent = $, this.#n.append(o), this.#a = n.createElement("div"), this.#a.className = "ht", this.#a.textContent = "Zoom in to comment", this.#a.hidden = !0, this.#t.append(this.#a), this.#n.addEventListener("load", (s) => this.#E(s.target), !0), this.#n.addEventListener("pointerdown", this.#S, !0), this.#t.addEventListener("pointerdown", (s) => {
      this.#c = { x: s.clientX, y: s.clientY, held: !1, box: null };
    }), this.#t.addEventListener("pointermove", (s) => {
      this.#k(s, !1), this.#C(s);
    }), this.#t.addEventListener("pointerup", (s) => {
      this.#M(s) || this.#k(s, !0);
    }), this.#t.addEventListener("pointercancel", (s) => this.#M(s)), this.#t.addEventListener("pointerout", (s) => {
      this.#t.contains(s.relatedTarget) || this.#$();
    }), this.#t.addEventListener("dblclick", (s) => this.#o && s.stopImmediatePropagation(), !0), this.#n.addEventListener("keydown", this.#q, !0), new MutationObserver((s) => {
      s.flatMap((c) => [...c.addedNodes, ...c.removedNodes]).some((c) => c instanceof Element && !c.matches(".pn, .rb")) && this.#b();
    }).observe(this.#r, { childList: !0 });
  }
  /** Comment mode on or off. The frame of Play gets the mode, so it takes the picks itself. */
  mode(t) {
    this.#o = t, this.#d.toggleAttribute("data-comment", t);
    const e = this.#n.querySelector(".ps iframe");
    e && d(e, "comment.mode", { on: t }), t || (this.#y(null), this.#a.hidden = !0, this.#c = null, this.#u = null, this.#m = null), this.#b();
  }
  /** The pins of the threads, from the host. Each frame of a board answers the box of its elements. */
  set(t) {
    this.#s.clear(), this.#f = [], (Array.isArray(t) ? t : []).forEach((e, i) => {
      const n = e?.anchor?.board, o = { pin: e, n: e?.num ?? i + 1 };
      n ? this.#s.set(n, [...this.#s.get(n) ?? [], o]) : this.#f.push(o);
    }), this.#b();
    for (const [e, i] of this.#s) {
      const n = this.#x(e)?.querySelector("iframe:last-of-type");
      n && d(n, "comment.pins", { pins: i.map((o) => o.pin) });
    }
  }
  /** A frame answered the viewer: the box under the pointer, a pick, the elements under a region, the boxes of the pins, or the copy of its DOM. */
  board(t, e, i) {
    const n = e ?? {};
    if (t === "comment.hit") {
      this.#y(i, n.box);
      return;
    }
    if (t === "comment.anchored") {
      const o = Array.isArray(n.reports) ? n.reports : [];
      this.#h.emit("comment.anchored", {
        reports: o.map((s) => ({
          ...s,
          ...s.anchor ? { anchor: { ...s.anchor, board: i } } : {}
        }))
      });
      return;
    }
    if (t === "comment.under") {
      const o = this.#u;
      if (o?.board === i) {
        const { board: s, box: a } = o;
        this.#u = null, this.#i({
          board: s,
          region: a,
          ...n.under?.length ? { under: n.under } : {},
          ...n.image ? { image: n.image } : {}
        });
      }
      return;
    }
    if (t === "comment.snapshotted") {
      const o = this.#m, s = this.#e.doc().boards[i];
      if (!o || o.board !== i) return;
      this.#m = null, this.#i(
        o.anchor,
        typeof n.html == "string" && s ? {
          html: n.html,
          board: i,
          viewport: { w: Math.round(s.w), h: Math.round(s.h) }
        } : void 0
      );
      return;
    }
    if (t === "comment.pick") {
      if (!n.anchor) return;
      const o = { ...n.anchor, board: i };
      delete o.viewport;
      const s = this.#e.doc().boards[i], a = this.#n.querySelector(".ps iframe");
      a && s && g(s) ? (this.#m = { anchor: o, board: i }, d(a, "comment.snapshot")) : this.#i(o);
      return;
    }
    for (const o of this.#s.get(i) ?? []) n.boxes?.[o.pin.id] && (o.box = n.boxes[o.pin.id]);
    this.#w(i);
  }
  #E(t) {
    if (!(t instanceof HTMLIFrameElement)) return;
    if (t.closest(".ps")) {
      this.#o && d(t, "comment.mode", { on: !0 });
      return;
    }
    const e = t.closest("[data-board]")?.dataset.board ?? "", i = this.#s.get(e);
    i && d(t, "comment.pins", { pins: i.map((n) => n.pin) });
  }
  #x(t) {
    return this.#r.querySelector(`[data-board="${CSS.escape(t)}"]`);
  }
  #i(t, e) {
    this.#h.emit("comment.pick", { anchor: t, ...e ? { snapshot: e } : {} });
  }
  #b() {
    const t = this.#d.ownerDocument;
    for (const e of this.#r.querySelectorAll(":scope > .pn, :scope > .pt")) e.remove();
    for (const e of this.#s.keys()) this.#w(e);
    if (this.#o)
      for (const { pin: e, n: i } of this.#f) {
        const n = e.anchor.canvas;
        if (!n || b(e)) continue;
        const o = this.#v(t, e, i);
        o.style.left = `${n.x}px`, o.style.top = `${n.y}px`, this.#r.append(o, ...this.#g(t, e, o));
      }
  }
  /** A pin with its number, or its check when the thread is answered. */
  #v(t, e, i) {
    const n = t.createElement("span");
    return n.className = e.state === "addressed" ? "pn done" : "pn", n.textContent = e.state === "addressed" ? "✓" : String(i), n;
  }
  /** The tag of a thread of another version under its pin: a triangle when its anchor changed, else only the version. Nothing for a thread of this version. */
  #g(t, e, i) {
    if (!e.match || e.match.version === e.n) return [];
    const n = t.createElement("span");
    return n.className = "pt", n.textContent = `${e.match.status === "changed" ? "▲ " : ""}from v${e.n}`, n.style.left = i.style.left, n.style.top = i.style.top, [n];
  }
  /** Draws the pins of a board inside its box. A region is its box, with the pin at its top right corner. A pixel is a pin at the pixel. A board is a pin on its label. An element is a pin at the top right corner of the element, or at the label when the box is not known. A resolved thread has no pin. */
  #w(t) {
    const e = this.#x(t);
    if (!e) return;
    for (const s of e.querySelectorAll(".pn, .rb, .pt")) s.remove();
    if (!this.#o) return;
    const i = e.ownerDocument, n = e.getBoundingClientRect(), o = e.offsetWidth / n.width;
    for (const { pin: s, n: a, box: c } of this.#s.get(t) ?? []) {
      if (b(s)) continue;
      const h = s.anchor, l = this.#v(i, s, a);
      if (h.region)
        e.append(y(i, h.region)), l.style.left = `${h.region.x + h.region.w}px`, l.style.top = `${h.region.y}px`;
      else if (h.point)
        l.style.left = `${c?.x ?? 0}px`, l.style.top = `${c?.y ?? 0}px`;
      else if (!h.element && !h.quote && !h.block) {
        const u = e.querySelector(".lb"), p = u && !u.hidden ? u.getBoundingClientRect() : n;
        l.style.left = `${(p.right - n.left) * o}px`, l.style.top = `${(p.top + p.height / 2 - n.top) * o}px`;
      } else
        l.style.left = `${c ? c.x + c.w : 0}px`, l.style.top = `${c?.y ?? 0}px`;
      e.append(l, ...this.#g(i, s, l));
    }
  }
  /** The outline of the element under the pointer, inside the box of its board. */
  #y(t, e) {
    this.#l?.remove(), this.#l = null;
    const i = t && e && this.#r.querySelector(`[data-board="${CSS.escape(t)}"]`);
    if (!i || !e) return;
    const n = i.ownerDocument.createElement("div");
    n.className = "hb", n.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px`, i.append(n), this.#l = n;
  }
  /** In comment mode the surface takes the pointer: a drag makes a region, and the viewer does not pan. */
  #S = (t) => {
    !this.#o || t.button !== 0 || !this.#t.contains(t.target) || (t.stopPropagation(), this.#c = { x: t.clientX, y: t.clientY, held: !0, box: null }, this.#t.setPointerCapture(t.pointerId));
  };
  /** The pointer moves while it is down in comment mode. Past 4 screen pixels, the box of the region follows it, in the space of the canvas. */
  #C(t) {
    const e = this.#c;
    if (!e?.held || !e.box && Math.hypot(t.clientX - e.x, t.clientY - e.y) < 4) return;
    const i = m(this.#e.camera(), { x: e.x, y: e.y }), n = m(this.#e.camera(), { x: t.clientX, y: t.clientY });
    e.box ??= this.#r.appendChild(y(this.#d.ownerDocument, { x: 0, y: 0, w: 0, h: 0 })), e.box.style.cssText = `left:${Math.min(i.x, n.x)}px;top:${Math.min(i.y, n.y)}px;width:${Math.abs(i.x - n.x)}px;height:${Math.abs(i.y - n.y)}px`;
  }
  /** The pointer goes up or stops. A drag becomes a region on the board with the largest overlap: its frame gives the elements and the picture under it. A region on no board is a canvas position at its middle. True when the pointer was held. */
  #M(t) {
    const e = this.#c;
    if (this.#c = null, e?.box?.remove(), !e?.held || (this.#t.hasPointerCapture(t.pointerId) && this.#t.releasePointerCapture(t.pointerId), !e.box)) return !1;
    const i = this.#e.camera(), n = m(i, { x: e.x, y: e.y }), o = m(i, { x: t.clientX, y: t.clientY }), s = k({
      x: Math.min(n.x, o.x),
      y: Math.min(n.y, o.y),
      w: Math.abs(n.x - o.x),
      h: Math.abs(n.y - o.y)
    }), a = w(this.#e.doc(), s);
    if (!a) {
      const h = { x: s.x + s.w / 2, y: s.y + s.h / 2 }, l = x(this.#e.doc(), h);
      return this.#i({ canvas: h, ...l ? { near: l } : {} }), !0;
    }
    const c = this.#x(a.board)?.querySelector("iframe:last-of-type");
    return c ? (this.#u = a, d(c, "comment.region", { box: a.box })) : this.#i({ board: a.board, region: a.box }), !0;
  }
  /** The pointer left the boards: the frame of the last one hides its loupe and its outline. */
  #$() {
    this.#p && d(this.#p, "comment.probe", { x: -1, y: -1 }), this.#p = null;
  }
  /** The pointer is at a point of the viewport. A board with a frame gets a probe, with the zoom of the canvas; a board with no frame shows the hint. A click on the label of a board points at the board, and a click on the ground at a canvas position. */
  #k(t, e) {
    if (!this.#o) return;
    const i = t.target, n = i.closest("[data-board]");
    this.#l && !n?.contains(this.#l) && this.#y(null), n || this.#$();
    const o = n?.querySelector("iframe:last-of-type");
    if (this.#a.hidden = !n || !!o, e) {
      const h = n?.dataset.board;
      if (h && i.closest(".lb")) {
        this.#i({ board: h });
        return;
      }
      const l = this.#t.getBoundingClientRect(), u = { x: t.clientX - l.left, y: t.clientY - l.top };
      if (!n) {
        const p = m(this.#e.camera(), u), f = x(this.#e.doc(), p);
        this.#i({ canvas: p, ...f ? { near: f } : {} });
        return;
      }
    }
    if (!n || !o) return;
    const s = o.getBoundingClientRect(), a = (t.clientX - s.left) * o.offsetWidth / s.width, c = (t.clientY - s.top) * o.offsetHeight / s.height;
    this.#p = o, d(o, "comment.probe", {
      x: a,
      y: c,
      zoom: this.#e.camera().zoom,
      ...e ? { pick: !0 } : {}
    });
  }
  #q = (t) => {
    const e = t.target?.closest(
      "input, textarea, select, [contenteditable]"
    ), i = t.target?.closest("[data-board]");
    this.#o && t.key === "Enter" && i ? (t.stopPropagation(), t.preventDefault(), this.#i({ board: i.dataset.board ?? "" })) : this.#o && t.key === "Escape" ? (t.stopPropagation(), this.#h.emit("comment.key", { key: "Escape" })) : t.key === "c" && !t.ctrlKey && !t.metaKey && !t.altKey && !e && (t.stopPropagation(), this.#h.emit("comment.key", { key: "c" }));
  };
}
export {
  S as Pins
};
