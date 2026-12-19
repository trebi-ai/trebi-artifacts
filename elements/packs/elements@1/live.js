const d = "trebi-artifact/1", i = { baseline: "", version: 0, targets: /* @__PURE__ */ new Map() };
let f = 0, l = null, c = !1, a = null, m = null;
const s = () => m ??= import("./chunks/patch-BsiQ_deN.js");
function r(e, t) {
  parent.postMessage({ v: d, type: "event", name: e, data: t }, "*");
}
function g() {
  const e = document.elementsFromPoint(innerWidth / 2, 1)[0];
  if (!e || e === document.documentElement || e === document.body) return;
  let t = "";
  for (let n = e; n.parentElement && n !== document.body; n = n.parentElement)
    t = [...n.parentElement.children].indexOf(n) + (t && `/${t}`);
  return { path: t, offset: e.getBoundingClientRect().top };
}
function u() {
  f = Date.now(), l = null;
  const e = g(), t = {
    x: scrollX,
    y: scrollY
  };
  e && (t.anchor = e), r("page.scroll", t);
}
addEventListener(
  "scroll",
  () => {
    if (l) return;
    const e = 200 - (Date.now() - f);
    e <= 0 ? u() : l = setTimeout(u, e);
  },
  { passive: !0 }
);
async function h(e) {
  c = !0;
  try {
    const t = await (await s()).patchSelf(e, i);
    t.remount ? r("page.remount", { anchor: t.anchor }) : r("page.patched", { changes: t.changes });
  } finally {
    if (c = !1, a) {
      const t = a;
      a = null, h(t);
    }
  }
}
addEventListener("message", (e) => {
  const t = e.data;
  if (!t || t.v !== d || t.type !== "event") return;
  const n = t.data ?? {};
  if (t.name === "scroll.restore") {
    const o = () => scrollTo(Number(n.x) || 0, Number(n.y) || 0);
    n.anchor ? s().then((p) => p.restoreAnchor(document, n.anchor) || o()) : o();
    return;
  }
  if (t.name === "files.changed") {
    const o = n.paths;
    if (!o?.length) return;
    if (c) {
      a = [...a ?? [], ...o];
      return;
    }
    h(o);
    return;
  }
  t.name === "live.jump" && typeof n.target == "string" && s().then((o) => o.jump(n.target, i));
});
fetch(location.href, { cache: "no-store" }).then(
  (e) => e.ok ? e.text() : "",
  () => ""
).then((e) => {
  e && (i.baseline = e, r("page.live", { patch: !0 }));
});
