const s = "trebi-artifact/1", a = { baseline: "", version: 0, targets: /* @__PURE__ */ new Map() };
let o = null;
function i(e, t) {
  const n = { v: s, type: "event", name: e };
  t !== void 0 && (n.data = t), parent.postMessage(n, "*");
}
const c = () => o ??= import("./patch-BpdNb-eX.js");
function r(e) {
  if (!e || typeof e != "object") return !1;
  const t = e;
  return t.v === s && t.type === "event";
}
function f() {
  addEventListener("message", (e) => {
    const t = e.data;
    !r(t) || t.name !== "files.changed" && t.name !== "live.jump" || t.name === "files.changed" && document.documentElement.hasAttribute("data-dc") || c().then((n) => n.onHost(t.name, t.data, a));
  }), fetch(location.href, { cache: "no-store" }).then(
    (e) => e.ok ? e.text() : "",
    () => ""
  ).then((e) => {
    e && (a.baseline = e, i("page.live", { patch: !0 }));
  });
}
export {
  r as i,
  c as l,
  i as p,
  f as s
};
