const d = "trebi-artifact/1", h = `
.pn { position: absolute; z-index: 2; box-sizing: border-box; width: calc(20px * var(--inv)); height: calc(20px * var(--inv)); margin: calc(-10px * var(--inv)) 0 0 calc(-10px * var(--inv)); border-radius: 50%; background: var(--t-primary); color: var(--t-primary-foreground); font: 700 calc(11px * var(--inv))/calc(20px * var(--inv)) var(--t-font-sans); text-align: center; pointer-events: none; }
.pn.done { background: var(--t-muted-foreground); }
.hb { position: absolute; z-index: 2; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-primary); border-radius: calc(4px * var(--inv)); pointer-events: none; }
.ht { position: absolute; left: 50%; bottom: 12px; z-index: 2; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: var(--t-foreground); color: var(--t-background); font-size: 12px; white-space: nowrap; pointer-events: none; }
.ht[hidden] { display: none; }
`, r = (a, t, e) => a.contentWindow?.postMessage({ v: d, type: "event", name: t, data: e }, "*");
class p {
  #p;
  #r;
  #s;
  #i;
  #a;
  #n = !1;
  /** The pins of each board, by the path of the board. */
  #t = /* @__PURE__ */ new Map();
  #o = null;
  #e;
  #c = { x: 0, y: 0 };
  constructor(t, e) {
    this.#p = t, this.#r = e, this.#s = t.shadowRoot, this.#i = this.#s.querySelector(".vp"), this.#a = this.#s.querySelector(".sf");
    const n = t.ownerDocument, i = n.createElement("style");
    i.textContent = h, this.#s.append(i), this.#e = n.createElement("div"), this.#e.className = "ht", this.#e.textContent = "Zoom in to comment", this.#e.hidden = !0, this.#i.append(this.#e), t.addEventListener("load", (s) => this.#u(s.target), !0), this.#i.addEventListener("pointerdown", (s) => {
      this.#c = { x: s.clientX, y: s.clientY };
    }), this.#i.addEventListener("pointermove", (s) => this.#m(s, !1)), this.#i.addEventListener("pointerup", (s) => {
      Math.hypot(s.clientX - this.#c.x, s.clientY - this.#c.y) < 3 && this.#m(s, !0);
    }), this.#i.addEventListener("dblclick", (s) => this.#n && s.stopImmediatePropagation(), !0), this.#p.addEventListener("keydown", this.#v, !0), new MutationObserver(() => this.#d()).observe(this.#a, { childList: !0 });
  }
  /** Comment mode on or off. The frame of Play gets the mode, so it takes the picks itself. */
  mode(t) {
    this.#n = t;
    const e = this.#s.querySelector(".ps iframe");
    e && r(e, "comment.mode", { on: t }), t || (this.#h(null), this.#e.hidden = !0), this.#d();
  }
  /** The pins of the threads, from the host. Each frame of a board answers the box of its elements. */
  set(t) {
    this.#t.clear(), (Array.isArray(t) ? t : []).forEach((e, n) => {
      const i = e?.anchor?.board;
      i && this.#t.set(i, [...this.#t.get(i) ?? [], { pin: e, n: n + 1 }]);
    }), this.#d();
    for (const [e, n] of this.#t) {
      const i = this.#l(e)?.querySelector("iframe:last-of-type");
      i && r(i, "comment.pins", { pins: n.map((s) => s.pin) });
    }
  }
  /** A frame of a board answered the viewer: the box under the pointer, a pick, or the boxes of the pins. */
  board(t, e, n) {
    const i = e ?? {};
    if (t === "comment.hit") {
      this.#h(n, i.box);
      return;
    }
    if (t === "comment.pick") {
      i.anchor && this.#r.emit("comment.pick", { anchor: { ...i.anchor, board: n } });
      return;
    }
    for (const s of this.#t.get(n) ?? []) i.boxes?.[s.pin.id] && (s.box = i.boxes[s.pin.id]);
    this.#f(n);
  }
  #u(t) {
    if (!(t instanceof HTMLIFrameElement)) return;
    if (t.closest(".ps")) {
      this.#n && r(t, "comment.mode", { on: !0 });
      return;
    }
    const e = t.closest("[data-board]")?.dataset.board ?? "", n = this.#t.get(e);
    n && r(t, "comment.pins", { pins: n.map((i) => i.pin) });
  }
  #l(t) {
    return this.#a.querySelector(`[data-board="${CSS.escape(t)}"]`);
  }
  #d() {
    for (const t of this.#t.keys()) this.#f(t);
  }
  /** Draws the pins of a board inside its box, at the top right corner of the element of each one, or at its label when the box is not known. A resolved thread has no pin. */
  #f(t) {
    const e = this.#l(t);
    if (e) {
      for (const n of e.querySelectorAll(".pn")) n.remove();
      if (this.#n)
        for (const { pin: n, n: i, box: s } of this.#t.get(t) ?? []) {
          if (n.state === "resolved") continue;
          const o = e.ownerDocument.createElement("span");
          o.className = n.state === "addressed" ? "pn done" : "pn", o.textContent = n.state === "addressed" ? "✓" : String(i), o.style.left = `${s ? s.x + s.w : 0}px`, o.style.top = `${s?.y ?? 0}px`, e.append(o);
        }
    }
  }
  /** The outline of the element under the pointer, inside the box of its board. */
  #h(t, e) {
    this.#o?.remove(), this.#o = null;
    const n = t && e && this.#a.querySelector(`[data-board="${CSS.escape(t)}"]`);
    if (!n || !e) return;
    const i = n.ownerDocument.createElement("div");
    i.className = "hb", i.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px`, n.append(i), this.#o = i;
  }
  /** The pointer is at a point of the viewport over a board. A board with a frame gets a probe; a board with no frame shows the hint. */
  #m(t, e) {
    if (!this.#n) return;
    const n = t.target.closest("[data-board]");
    this.#o && !n?.contains(this.#o) && this.#h(null);
    const i = n?.querySelector("iframe:last-of-type");
    if (this.#e.hidden = !n || !!i, !n || !i) return;
    const s = i.getBoundingClientRect(), o = (t.clientX - s.left) * i.offsetWidth / s.width, c = (t.clientY - s.top) * i.offsetHeight / s.height;
    r(i, "comment.probe", e ? { x: o, y: c, pick: !0 } : { x: o, y: c });
  }
  #v = (t) => {
    const e = t.target?.closest(
      "input, textarea, select, [contenteditable]"
    );
    this.#n && t.key === "Escape" ? (t.stopPropagation(), this.#r.emit("comment.key", { key: "Escape" })) : t.key === "c" && !t.ctrlKey && !t.metaKey && !t.altKey && !e && (t.stopPropagation(), this.#r.emit("comment.key", { key: "c" }));
  };
}
export {
  p as Pins
};
