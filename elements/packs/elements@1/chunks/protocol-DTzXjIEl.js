const r = "trebi-artifact/1", o = 2097152;
function c(e) {
  return { v: r, type: "hello", runtime: e };
}
function i(e, t) {
  const a = {
    v: r,
    type: "request",
    id: t,
    capability: e.capability,
    method: e.method
  };
  return "args" in e && (a.args = e.args), a;
}
function u(e) {
  return { v: r, type: "cancel", id: e };
}
function l(e, t) {
  return { v: r, type: "event", name: e, data: t };
}
function n(e) {
  return typeof e == "object" && e !== null && !Array.isArray(e);
}
function f(e) {
  if (!n(e) || e.v !== r) return null;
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
export {
  o as M,
  r as P,
  i as a,
  l as b,
  u as c,
  f as d,
  c as e
};
