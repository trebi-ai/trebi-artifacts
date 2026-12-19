import "./index.js";
const r = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i;
class o {
  constructor(t, e) {
    this.doc = t, this.trebi = e, this.#e.add(t.getAttribute("src") ?? "doc.md");
  }
  doc;
  trebi;
  #s = [];
  /** The paths that hold the text of the doc: the one that the page reads, and the entry of the manifest. */
  #e = /* @__PURE__ */ new Set();
  #n = 0;
  #i = !1;
  #t = [];
  start() {
    this.#s.push(
      this.trebi.on("snapshot", (t) => {
        this.answer(t.request, t.blocks);
      }),
      this.trebi.on(
        "files.changed",
        (t) => this.changed(Array.isArray(t.paths) ? [...t.paths] : [])
      ),
      this.trebi.on("live.jump", (t) => {
        t.target && this.doc.showChange(t.target);
      })
    ), this.readEntry(), this.doc.settled().then(() => this.trebi.emit("page.live", { patch: !0 }));
  }
  stop() {
    for (const t of this.#s.splice(0)) t();
  }
  async answer(t, e) {
    const s = await this.doc.snapshot(e);
    this.trebi.emit("snapshot.result", { request: t, images: s });
  }
  /** A change of the files. A change that comes during a patch waits for it, in one patch. */
  changed(t) {
    if (t.length !== 0) {
      if (this.#i) {
        this.#t.push(...t);
        return;
      }
      this.#i = !0, this.patch(t).finally(() => {
        if (this.#i = !1, this.#t.length === 0) return;
        const e = [...new Set(this.#t)];
        this.#t = [], this.changed(e);
      });
    }
  }
  /** Patches the text and the images that changed, and tells the host what changed. */
  async patch(t) {
    const e = [];
    if (t.some((i) => this.#e.has(i)))
      try {
        const i = await this.doc.patch();
        i && e.push(...i);
      } catch (i) {
        console.warn(`doc: the patch failed: ${i instanceof Error ? i.message : String(i)}`), this.trebi.emit("page.remount", {});
        return;
      }
    const s = t.filter((i) => r.test(i));
    s.length > 0 && e.push(...await this.doc.refreshImages(s, ++this.#n)), e.length > 0 && this.trebi.emit("page.patched", { changes: e });
  }
  /** The entry of the manifest, when the text of the doc has another path than doc.md. */
  async readEntry() {
    try {
      const t = await fetch(new URL("trebi.json", this.doc.ownerDocument.baseURI), {
        cache: "no-store"
      });
      if (!t.ok) return;
      const e = (await t.json()).entry;
      typeof e == "string" && e !== "" && this.#e.add(e);
    } catch {
    }
  }
}
if (typeof document < "u" && document.documentElement.hasAttribute("data-trebi-doc")) {
  const n = document.querySelector("t-markdown"), t = window.trebi, e = new URL(document.baseURI).searchParams.get("print") === "1";
  e && (document.documentElement.dataset.theme = "light", document.documentElement.style.colorScheme = "light", document.documentElement.setAttribute("data-print-wait", ""));
  const s = () => {
    e && document.documentElement.setAttribute("data-print-ready", ""), t?.ready();
  };
  if (n && t) {
    const i = new o(n, t);
    n.settled().then(s), i.start();
  } else
    e && document.documentElement.setAttribute("data-print-ready", ""), t?.ready();
}
export {
  o as DocViewer
};
