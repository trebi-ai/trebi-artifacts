const t = "trebi-artifact/1", c = 20, o = 2048, i = 2097152;
function s(e) {
  return { v: t, type: "hello", runtime: e };
}
function u(e, r) {
  const a = {
    v: t,
    type: "request",
    id: r,
    capability: e.capability,
    method: e.method
  };
  return "args" in e && (a.args = e.args), a;
}
function l(e) {
  return { v: t, type: "cancel", id: e };
}
function f(e, r) {
  return { v: t, type: "event", name: e, data: r };
}
function n(e) {
  return typeof e == "object" && e !== null && !Array.isArray(e);
}
function y(e) {
  if (!n(e) || e.v !== t) return null;
  switch (e.type) {
    case "ready":
      return n(e.artifact) && Array.isArray(e.capabilities) ? e : null;
    case "response":
      return typeof e.id == "string" ? e : null;
    case "error":
      return typeof e.id == "string" && n(e.error) && typeof e.error.code == "string" && typeof e.error.message == "string" ? e : null;
    case "event":
      return typeof e.name == "string" ? e : null;
    default:
      return null;
  }
}
const p = "_trebi/chat", d = "chat";
export {
  p as C,
  c as M,
  t as P,
  u as a,
  f as b,
  l as c,
  y as d,
  s as e,
  d as f,
  o as g,
  i as h
};
