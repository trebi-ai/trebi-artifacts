const o = "trebi-artifact/1", a = { baseline: "", version: 0, targets: /* @__PURE__ */ new Map() };
function s(e, t) {
  const n = { v: o, type: "event", name: e };
  t !== void 0 && (n.data = t), parent.postMessage(n, "*");
}
const i = () => import("./patch-CnHspNnu.js"), c = () => import("./pick-gN_F34G-.js");
function r(e) {
  if (!e || typeof e != "object") return !1;
  const t = e;
  return t.v === o && t.type === "event";
}
function f() {
  addEventListener("message", (e) => {
    const t = e.data;
    if (r(t)) {
      if (`${t.name}`.startsWith("comment.")) {
        c().then((n) => n.onComment(t.name, t.data));
        return;
      }
      t.name !== "files.changed" && t.name !== "live.jump" || t.name === "files.changed" && document.documentElement.hasAttribute("data-dc") || i().then((n) => n.onHost(t.name, t.data, a));
    }
  }), addEventListener("keydown", (e) => {
    const t = e.target?.closest("input,textarea,select,[contenteditable]");
    e.key === "c" && !e.ctrlKey && !e.metaKey && !e.altKey && !t && s("comment.key", { key: "c" });
  }), fetch(location.href, { cache: "no-store" }).then(
    (e) => e.ok ? e.text() : "",
    () => ""
  ).then((e) => {
    e && (a.baseline = e, s("page.live", { patch: !0 }));
  });
}
export {
  r as i,
  i as l,
  s as p,
  f as s
};
