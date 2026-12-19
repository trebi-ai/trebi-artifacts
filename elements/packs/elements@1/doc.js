import "./index.js";
class s {
  constructor(t, e) {
    this.doc = t, this.trebi = e;
  }
  doc;
  trebi;
  #t = null;
  start() {
    this.#t = this.trebi.on("snapshot", (t) => {
      this.answer(t.request, t.blocks);
    });
  }
  stop() {
    this.#t?.(), this.#t = null;
  }
  async answer(t, e) {
    const o = await this.doc.snapshot(e);
    this.trebi.emit("snapshot.result", { request: t, images: o });
  }
}
if (typeof document < "u" && document.documentElement.hasAttribute("data-trebi-doc")) {
  const n = document.querySelector("t-markdown"), t = window.trebi, e = new URL(document.baseURI).searchParams.get("print") === "1";
  e && (document.documentElement.dataset.theme = "light", document.documentElement.style.colorScheme = "light", document.documentElement.setAttribute("data-print-wait", ""));
  const o = () => {
    e && document.documentElement.setAttribute("data-print-ready", ""), t?.ready();
  };
  n && t ? (new s(n, t).start(), n.settled().then(o)) : (e && document.documentElement.setAttribute("data-print-ready", ""), t?.ready());
}
export {
  s as DocViewer
};
