import "./chunks/index-SrEAi_Dk.js";
const m = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i;
class u {
  constructor(t, e) {
    this.doc = t, this.trebi = e, this.#r.add(t.getAttribute("src") ?? "doc.md");
  }
  doc;
  trebi;
  #o = [];
  /** The paths that hold the text of the doc: the one that the page reads, and the entry of the manifest. */
  #r = /* @__PURE__ */ new Set();
  #l = 0;
  #c = !1;
  #i = [];
  #e = !1;
  /** The Comment button of a selection of text, the range of the selection, and its text. */
  #t = null;
  #n = null;
  #a = "";
  start() {
    this.#o.push(
      this.trebi.on("snapshot", (t) => {
        this.answer(t.request, t.blocks);
      }),
      this.trebi.on(
        "files.changed",
        (t) => this.changed(Array.isArray(t.paths) ? [...t.paths] : [])
      ),
      this.trebi.on("live.jump", (t) => {
        t.target && this.doc.showChange(t.target);
      }),
      this.trebi.on("comment.mode", (t) => this.#h(t?.on === !0))
    ), this.readEntry(), this.doc.settled().then(() => this.trebi.emit("page.live", { patch: !0 })), this.doc.ownerDocument.addEventListener("keydown", this.#u), this.#o.push(() => this.doc.ownerDocument.removeEventListener("keydown", this.#u));
  }
  stop() {
    this.#h(!1);
    for (const t of this.#o.splice(0)) t();
  }
  /** Comment mode on or off. On, a click on a block picks the block, and a selection of text shows Comment. */
  #h(t) {
    if (t === this.#e) return;
    this.#e = t;
    const e = this.doc.ownerDocument;
    this.doc.removeEventListener("click", this.#d, !0), e.removeEventListener("selectionchange", this.#m), this.#s(), t && (this.doc.addEventListener("click", this.#d, !0), e.addEventListener("selectionchange", this.#m));
  }
  #s() {
    this.#t?.remove(), this.#n = null, this.#a = "";
  }
  #d = (t) => {
    if (!this.#e) return;
    const e = t.composedPath();
    if (e.some((i) => i instanceof Element && i.hasAttribute("data-comment"))) return;
    t.stopPropagation(), t.preventDefault(), this.#s();
    const n = e.find((i) => i instanceof Element && i.hasAttribute("data-block"));
    n instanceof Element && this.trebi.emit("comment.pick", {
      anchor: { block: n.getAttribute("data-block") ?? "" }
    });
  };
  /** Shows Comment at the end of a selection of the text, else hides it. */
  #m = () => {
    const t = this.doc.ownerDocument.getSelection(), e = t?.toString() ?? "", n = t?.rangeCount && e.trim() ? t.getRangeAt(0) : null, i = this.doc.shadowRoot?.querySelector('[part="content"]'), c = n?.commonAncestorContainer, d = !!c && (i?.contains(c) || c.contains(this.doc));
    if (!this.#e || !n || !i || !d) {
      this.#s();
      return;
    }
    if (this.#n = n.cloneRange(), this.#a = e, !this.#t) {
      const s = this.doc.ownerDocument.createElement("button");
      s.type = "button", s.textContent = "Comment", s.style.cssText = "position: fixed; z-index: 2147483647; font: 12px var(--t-font-sans, system-ui); padding: 2px 8px; border: 0; border-radius: 6px; background: var(--t-primary, #2f6fe4); color: var(--t-primary-foreground, #fff); cursor: pointer", s.addEventListener("mousedown", (r) => r.preventDefault()), s.addEventListener("click", () => {
        const r = this.#n ? this.doc.quoteAnchor(this.#n, this.#a) : null;
        this.#s(), r && this.trebi.emit("comment.pick", { anchor: r });
      }), this.#t = s;
    }
    const a = n.getBoundingClientRect(), h = a.width || a.height ? a : this.doc.getBoundingClientRect();
    this.#t.style.left = `${Math.round(h.right)}px`, this.#t.style.top = `${Math.round(h.bottom)}px`, this.doc.ownerDocument.body.append(this.#t);
  };
  #u = (t) => {
    if (t.ctrlKey || t.metaKey || t.altKey || t.isComposing) return;
    const e = t.target?.closest?.(
      "input, textarea, select, [contenteditable]"
    );
    t.key === "Escape" && this.#e ? this.trebi.emit("comment.key", { key: "Escape" }) : t.key === "c" && !e && this.trebi.emit("comment.key", { key: "c" });
  };
  async answer(t, e) {
    const n = await this.doc.snapshot(e);
    this.trebi.emit("snapshot.result", { request: t, images: n });
  }
  /** A change of the files. A change that comes during a patch waits for it, in one patch. */
  changed(t) {
    if (t.length !== 0) {
      if (this.#c) {
        this.#i.push(...t);
        return;
      }
      this.#c = !0, this.patch(t).finally(() => {
        if (this.#c = !1, this.#i.length === 0) return;
        const e = [...new Set(this.#i)];
        this.#i = [], this.changed(e);
      });
    }
  }
  /** Patches the text and the images that changed, and tells the host what changed. */
  async patch(t) {
    const e = [];
    if (t.some((i) => this.#r.has(i)))
      try {
        const i = await this.doc.patch();
        i && e.push(...i);
      } catch (i) {
        console.warn(`doc: the patch failed: ${i instanceof Error ? i.message : String(i)}`), this.trebi.emit("page.remount", {});
        return;
      }
    const n = t.filter((i) => m.test(i));
    n.length > 0 && e.push(...await this.doc.refreshImages(n, ++this.#l)), e.length > 0 && this.trebi.emit("page.patched", { changes: e });
  }
  /** The entry of the manifest, when the text of the doc has another path than doc.md. */
  async readEntry() {
    try {
      const t = await fetch(new URL("trebi.json", this.doc.ownerDocument.baseURI), {
        cache: "no-store"
      });
      if (!t.ok) return;
      const e = (await t.json()).entry;
      typeof e == "string" && e !== "" && this.#r.add(e);
    } catch {
    }
  }
}
if (typeof document < "u" && document.documentElement.hasAttribute("data-trebi-doc")) {
  const o = document.querySelector("t-markdown"), t = window.trebi, e = new URL(document.baseURI).searchParams.get("print") === "1";
  e && (document.documentElement.dataset.theme = "light", document.documentElement.style.colorScheme = "light", document.documentElement.setAttribute("data-print-wait", ""));
  const n = () => {
    e && document.documentElement.setAttribute("data-print-ready", ""), t?.ready();
  };
  if (o && t) {
    const i = new u(o, t);
    o.settled().then(n), i.start();
  } else
    e && document.documentElement.setAttribute("data-print-ready", ""), t?.ready();
}
export {
  u as DocViewer
};
