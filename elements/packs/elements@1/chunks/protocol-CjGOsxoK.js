const r = "trebi-artifact/1";
function o(e) {
  return { v: r, type: "hello", runtime: e };
}
function c(e, t) {
  const a = {
    v: r,
    type: "request",
    id: t,
    capability: e.capability,
    method: e.method
  };
  return "args" in e && (a.args = e.args), a;
}
function i(e) {
  return { v: r, type: "cancel", id: e };
}
function u(e, t) {
  return { v: r, type: "event", name: e, data: t };
}
function n(e) {
  return typeof e == "object" && e !== null && !Array.isArray(e);
}
function l(e) {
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
  r as P,
  c as a,
  u as b,
  i as c,
  l as d,
  o as e
};
