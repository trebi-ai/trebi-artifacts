import { i as a, l as i, s as d, p as m } from "./chunks/sync-CKKnMGJS.js";
function u() {
  const e = document.elementsFromPoint(innerWidth / 2, 1)[0];
  if (!e || e === document.documentElement || e === document.body) return;
  let t = "";
  for (let n = e; n.parentElement && n !== document.body; n = n.parentElement)
    t = [...n.parentElement.children].indexOf(n) + (t && `/${t}`);
  return { path: t, offset: e.getBoundingClientRect().top };
}
let l = 0, o = null;
function s() {
  l = Date.now(), o = null;
  const e = u(), t = {
    x: scrollX,
    y: scrollY
  };
  e && (t.anchor = e), m("page.scroll", t);
}
addEventListener(
  "scroll",
  () => {
    if (o) return;
    const e = 200 - (Date.now() - l);
    e <= 0 ? s() : o = setTimeout(s, e);
  },
  { passive: !0 }
);
addEventListener("message", (e) => {
  const t = e.data;
  if (!a(t) || t.name !== "scroll.restore") return;
  const n = t.data ?? {}, r = () => scrollTo(Number(n.x) || 0, Number(n.y) || 0);
  n.anchor ? i().then((c) => c.restoreAnchor(document, n.anchor) || r()) : r();
});
d();
