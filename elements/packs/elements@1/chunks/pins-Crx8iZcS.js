import { b as y, i as v } from "./canvas-BJzNzsno.js";
const f = (c, t) => ({
  x: (t.x - c.x) / c.zoom,
  y: (t.y - c.y) / c.zoom
});
function m(c, t) {
  let e = null, i = Number.POSITIVE_INFINITY;
  for (const n of y(c)) {
    const o = c.boards[n], s = Math.hypot(
      Math.max(o.x - t.x, t.x - o.x - o.w, 0),
      Math.max(o.y - t.y, t.y - o.y - o.h, 0)
    );
    s < i && (e = n, i = s);
  }
  return e;
}
function g(c, t) {
  let e = null, i = 0;
  for (const n of y(c)) {
    const o = c.boards[n], s = Math.max(t.x, o.x), r = Math.max(t.y, o.y), a = Math.min(t.x + t.w, o.x + o.w), h = Math.min(t.y + t.h, o.y + o.h);
    a <= s || h <= r || (a - s) * (h - r) <= i || (i = (a - s) * (h - r), e = { board: n, box: { x: s - o.x, y: r - o.y, w: a - s, h: h - r } });
  }
  return e;
}
const w = "trebi-artifact/1", M = `
.pn { position: absolute; z-index: 2; box-sizing: border-box; width: calc(20px * var(--inv)); height: calc(20px * var(--inv)); margin: calc(-10px * var(--inv)) 0 0 calc(-10px * var(--inv)); border-radius: 50%; background: var(--t-primary); color: var(--t-primary-foreground); font: 700 calc(11px * var(--inv))/calc(20px * var(--inv)) var(--t-font-sans); text-align: center; pointer-events: none; }
.pn.done { background: var(--t-muted-foreground); }
.hb { position: absolute; z-index: 2; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-primary); border-radius: calc(4px * var(--inv)); pointer-events: none; }
.rb { position: absolute; z-index: 3; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-wait, #e9a21a); border-radius: calc(4px * var(--inv)); background: color-mix(in oklch, var(--t-wait, #e9a21a) 12%, transparent); pointer-events: none; }
.ht { position: absolute; left: 50%; bottom: 12px; z-index: 2; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: var(--t-foreground); color: var(--t-background); font-size: 12px; white-space: nowrap; pointer-events: none; }
.ht[hidden] { display: none; }
:host([data-comment]) .lb { pointer-events: auto; cursor: pointer; }
`, l = (c, t, e) => c.contentWindow?.postMessage(
  { v: w, type: "event", name: t, ...e === void 0 ? {} : { data: e } },
  "*"
), k = (c) => ({
  x: Math.round(c.x),
  y: Math.round(c.y),
  w: Math.round(c.w),
  h: Math.round(c.h)
});
function b(c, t) {
  const e = c.createElement("div");
  return e.className = "rb", e.style.cssText = `left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px`, e;
}
class E {
  #d;
  #l;
  #e;
  #o;
  #t;
  #r;
  #n = !1;
  /** The pins of each board, by the path of the board. */
  #s = /* @__PURE__ */ new Map();
  /** The pins of canvas positions, which are on no board. */
  #x = [];
  #h = null;
  #a;
  #c = null;
  /** The frame of the board that got the last probe: it hides its loupe when the pointer leaves. */
  #p = null;
  /** The region that waits for the answer of the frame of its board. */
  #u = null;
  /** The pick of the stage in Play that waits for the copy of the DOM of the board. */
  #f = null;
  constructor(t, e, i) {
    this.#d = t, this.#l = e, this.#e = i, this.#o = t.shadowRoot, this.#t = this.#o.querySelector(".vp"), this.#r = this.#o.querySelector(".sf");
    const n = t.ownerDocument, o = n.createElement("style");
    o.textContent = M, this.#o.append(o), this.#a = n.createElement("div"), this.#a.className = "ht", this.#a.textContent = "Zoom in to comment", this.#a.hidden = !0, this.#t.append(this.#a), t.addEventListener("load", (s) => this.#$(s.target), !0), this.#o.addEventListener("pointerdown", this.#E, !0), this.#t.addEventListener("pointerdown", (s) => {
      this.#c = { x: s.clientX, y: s.clientY, held: !1, box: null };
    }), this.#t.addEventListener("pointermove", (s) => {
      this.#k(s, !1), this.#S(s);
    }), this.#t.addEventListener("pointerup", (s) => {
      this.#w(s) || this.#k(s, !0);
    }), this.#t.addEventListener("pointercancel", (s) => this.#w(s)), this.#t.addEventListener("pointerout", (s) => {
      this.#t.contains(s.relatedTarget) || this.#M();
    }), this.#t.addEventListener("dblclick", (s) => this.#n && s.stopImmediatePropagation(), !0), this.#o.addEventListener("keydown", this.#C, !0), new MutationObserver((s) => {
      s.flatMap((a) => [...a.addedNodes, ...a.removedNodes]).some((a) => a instanceof Element && !a.matches(".pn, .rb")) && this.#b();
    }).observe(this.#r, { childList: !0 });
  }
  /** Comment mode on or off. The frame of Play gets the mode, so it takes the picks itself. */
  mode(t) {
    this.#n = t, this.#d.toggleAttribute("data-comment", t);
    const e = this.#o.querySelector(".ps iframe");
    e && l(e, "comment.mode", { on: t }), t || (this.#y(null), this.#a.hidden = !0, this.#c = null, this.#u = null, this.#f = null), this.#b();
  }
  /** The pins of the threads, from the host. Each frame of a board answers the box of its elements. */
  set(t) {
    this.#s.clear(), this.#x = [], (Array.isArray(t) ? t : []).forEach((e, i) => {
      const n = e?.anchor?.board;
      n ? this.#s.set(n, [...this.#s.get(n) ?? [], { pin: e, n: i + 1 }]) : this.#x.push({ pin: e, n: i + 1 });
    }), this.#b();
    for (const [e, i] of this.#s) {
      const n = this.#m(e)?.querySelector("iframe:last-of-type");
      n && l(n, "comment.pins", { pins: i.map((o) => o.pin) });
    }
  }
  /** A frame answered the viewer: the box under the pointer, a pick, the elements under a region, the boxes of the pins, or the copy of its DOM. */
  board(t, e, i) {
    const n = e ?? {};
    if (t === "comment.hit") {
      this.#y(i, n.box);
      return;
    }
    if (t === "comment.under") {
      const o = this.#u;
      if (o?.board === i) {
        const { board: s, box: r } = o;
        this.#u = null, this.#i({
          board: s,
          region: r,
          ...n.under?.length ? { under: n.under } : {},
          ...n.image ? { image: n.image } : {}
        });
      }
      return;
    }
    if (t === "comment.snapshotted") {
      const o = this.#f, s = this.#e.doc().boards[i];
      if (!o || o.board !== i) return;
      this.#f = null, this.#i(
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
      const s = this.#e.doc().boards[i], r = this.#o.querySelector(".ps iframe");
      r && s && v(s) ? (this.#f = { anchor: o, board: i }, l(r, "comment.snapshot")) : this.#i(o);
      return;
    }
    for (const o of this.#s.get(i) ?? []) n.boxes?.[o.pin.id] && (o.box = n.boxes[o.pin.id]);
    this.#g(i);
  }
  #$(t) {
    if (!(t instanceof HTMLIFrameElement)) return;
    if (t.closest(".ps")) {
      this.#n && l(t, "comment.mode", { on: !0 });
      return;
    }
    const e = t.closest("[data-board]")?.dataset.board ?? "", i = this.#s.get(e);
    i && l(t, "comment.pins", { pins: i.map((n) => n.pin) });
  }
  #m(t) {
    return this.#r.querySelector(`[data-board="${CSS.escape(t)}"]`);
  }
  #i(t, e) {
    this.#l.emit("comment.pick", { anchor: t, ...e ? { snapshot: e } : {} });
  }
  #b() {
    const t = this.#d.ownerDocument;
    for (const e of this.#r.querySelectorAll(":scope > .pn")) e.remove();
    for (const e of this.#s.keys()) this.#g(e);
    if (this.#n)
      for (const { pin: e, n: i } of this.#x) {
        const n = e.anchor.canvas;
        if (!n || e.state === "resolved") continue;
        const o = this.#v(t, e, i);
        o.style.left = `${n.x}px`, o.style.top = `${n.y}px`, this.#r.append(o);
      }
  }
  #v(t, e, i) {
    const n = t.createElement("span");
    return n.className = e.state === "addressed" ? "pn done" : "pn", n.textContent = e.state === "addressed" ? "✓" : String(i), n;
  }
  /** Draws the pins of a board inside its box. A region is its box, with the pin at its top right corner. A pixel is a pin at the pixel. A board is a pin on its label. An element is a pin at the top right corner of the element, or at the label when the box is not known. A resolved thread has no pin. */
  #g(t) {
    const e = this.#m(t);
    if (!e) return;
    for (const s of e.querySelectorAll(".pn, .rb")) s.remove();
    if (!this.#n) return;
    const i = e.ownerDocument, n = e.getBoundingClientRect(), o = e.offsetWidth / n.width;
    for (const { pin: s, n: r, box: a } of this.#s.get(t) ?? []) {
      if (s.state === "resolved") continue;
      const h = s.anchor, d = this.#v(i, s, r);
      if (h.region)
        e.append(b(i, h.region)), d.style.left = `${h.region.x + h.region.w}px`, d.style.top = `${h.region.y}px`;
      else if (h.point)
        d.style.left = `${a?.x ?? 0}px`, d.style.top = `${a?.y ?? 0}px`;
      else if (!h.element && !h.quote && !h.block) {
        const u = e.querySelector(".lb"), p = u && !u.hidden ? u.getBoundingClientRect() : n;
        d.style.left = `${(p.right - n.left) * o}px`, d.style.top = `${(p.top + p.height / 2 - n.top) * o}px`;
      } else
        d.style.left = `${a ? a.x + a.w : 0}px`, d.style.top = `${a?.y ?? 0}px`;
      e.append(d);
    }
  }
  /** The outline of the element under the pointer, inside the box of its board. */
  #y(t, e) {
    this.#h?.remove(), this.#h = null;
    const i = t && e && this.#r.querySelector(`[data-board="${CSS.escape(t)}"]`);
    if (!i || !e) return;
    const n = i.ownerDocument.createElement("div");
    n.className = "hb", n.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px`, i.append(n), this.#h = n;
  }
  /** In comment mode the surface takes the pointer: a drag makes a region, and the viewer does not pan. */
  #E = (t) => {
    !this.#n || t.button !== 0 || !this.#t.contains(t.target) || (t.stopPropagation(), this.#c = { x: t.clientX, y: t.clientY, held: !0, box: null }, this.#t.setPointerCapture(t.pointerId));
  };
  /** The pointer moves while it is down in comment mode. Past 4 screen pixels, the box of the region follows it, in the space of the canvas. */
  #S(t) {
    const e = this.#c;
    if (!e?.held || !e.box && Math.hypot(t.clientX - e.x, t.clientY - e.y) < 4) return;
    const i = f(this.#e.camera(), { x: e.x, y: e.y }), n = f(this.#e.camera(), { x: t.clientX, y: t.clientY });
    e.box ??= this.#r.appendChild(b(this.#d.ownerDocument, { x: 0, y: 0, w: 0, h: 0 })), e.box.style.cssText = `left:${Math.min(i.x, n.x)}px;top:${Math.min(i.y, n.y)}px;width:${Math.abs(i.x - n.x)}px;height:${Math.abs(i.y - n.y)}px`;
  }
  /** The pointer goes up or stops. A drag becomes a region on the board with the largest overlap: its frame gives the elements and the picture under it. A region on no board is a canvas position at its middle. True when the pointer was held. */
  #w(t) {
    const e = this.#c;
    if (this.#c = null, e?.box?.remove(), !e?.held || (this.#t.hasPointerCapture(t.pointerId) && this.#t.releasePointerCapture(t.pointerId), !e.box)) return !1;
    const i = this.#e.camera(), n = f(i, { x: e.x, y: e.y }), o = f(i, { x: t.clientX, y: t.clientY }), s = k({
      x: Math.min(n.x, o.x),
      y: Math.min(n.y, o.y),
      w: Math.abs(n.x - o.x),
      h: Math.abs(n.y - o.y)
    }), r = g(this.#e.doc(), s);
    if (!r) {
      const h = { x: s.x + s.w / 2, y: s.y + s.h / 2 }, d = m(this.#e.doc(), h);
      return this.#i({ canvas: h, ...d ? { near: d } : {} }), !0;
    }
    const a = this.#m(r.board)?.querySelector("iframe:last-of-type");
    return a ? (this.#u = r, l(a, "comment.region", { box: r.box })) : this.#i({ board: r.board, region: r.box }), !0;
  }
  /** The pointer left the boards: the frame of the last one hides its loupe and its outline. */
  #M() {
    this.#p && l(this.#p, "comment.probe", { x: -1, y: -1 }), this.#p = null;
  }
  /** The pointer is at a point of the viewport. A board with a frame gets a probe, with the zoom of the canvas; a board with no frame shows the hint. A click on the label of a board points at the board, and a click on the ground at a canvas position. */
  #k(t, e) {
    if (!this.#n) return;
    const i = t.target, n = i.closest("[data-board]");
    this.#h && !n?.contains(this.#h) && this.#y(null), n || this.#M();
    const o = n?.querySelector("iframe:last-of-type");
    if (this.#a.hidden = !n || !!o, e) {
      const h = n?.dataset.board;
      if (h && i.closest(".lb")) {
        this.#i({ board: h });
        return;
      }
      const d = this.#t.getBoundingClientRect(), u = { x: t.clientX - d.left, y: t.clientY - d.top };
      if (!n) {
        const p = f(this.#e.camera(), u), x = m(this.#e.doc(), p);
        this.#i({ canvas: p, ...x ? { near: x } : {} });
        return;
      }
    }
    if (!n || !o) return;
    const s = o.getBoundingClientRect(), r = (t.clientX - s.left) * o.offsetWidth / s.width, a = (t.clientY - s.top) * o.offsetHeight / s.height;
    this.#p = o, l(o, "comment.probe", {
      x: r,
      y: a,
      zoom: this.#e.camera().zoom,
      ...e ? { pick: !0 } : {}
    });
  }
  #C = (t) => {
    const e = t.target?.closest(
      "input, textarea, select, [contenteditable]"
    ), i = t.target?.closest("[data-board]");
    this.#n && t.key === "Enter" && i ? (t.stopPropagation(), t.preventDefault(), this.#i({ board: i.dataset.board ?? "" })) : this.#n && t.key === "Escape" ? (t.stopPropagation(), this.#l.emit("comment.key", { key: "Escape" })) : t.key === "c" && !t.ctrlKey && !t.metaKey && !t.altKey && !e && (t.stopPropagation(), this.#l.emit("comment.key", { key: "c" }));
  };
}
export {
  E as Pins
};
