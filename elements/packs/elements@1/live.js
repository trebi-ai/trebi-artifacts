const s = "trebi-artifact/1";
let r = 0, a = null;
function n() {
  r = Date.now(), a = null, parent.postMessage(
    { v: s, type: "event", name: "page.scroll", data: { x: scrollX, y: scrollY } },
    "*"
  );
}
addEventListener(
  "scroll",
  () => {
    if (a) return;
    const t = Math.max(0, 200 - (Date.now() - r));
    t === 0 ? n() : a = setTimeout(n, t);
  },
  { passive: !0 }
);
addEventListener("message", (t) => {
  const e = t.data;
  if (!e || e.v !== s || e.type !== "event" || e.name !== "scroll.restore") return;
  const l = typeof e.data?.x == "number" ? e.data.x : 0, o = typeof e.data?.y == "number" ? e.data.y : 0;
  scrollTo(l, o);
});
