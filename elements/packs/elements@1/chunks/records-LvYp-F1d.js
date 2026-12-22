import { f as y, a as S } from "./trebi-B5QnR68A.js";
async function a(n, r = "GET", o) {
  let s = 0, e = null;
  try {
    const i = await fetch(n, {
      method: r,
      headers: o && { "content-type": "application/json" },
      body: o && JSON.stringify(o)
    });
    s = i.status, e = await i.json().catch(() => null);
  } catch {
  }
  if (s >= 200 && s < 300 && e !== null) return e;
  const t = y(s, e);
  throw new S(t.code, t.message, t.details);
}
function d(n) {
  const r = n.toString();
  return r ? `?${r}` : "";
}
function w(n) {
  const r = new URLSearchParams();
  for (const { field: o, op: s, value: e } of n.where ?? [])
    r.append("where", `${o}:${s}:${Array.isArray(e) ? e.join("|") : e}`);
  return n.q && r.set("q", n.q), n.limit !== void 0 && r.set("limit", String(n.limit)), r;
}
const v = (n) => `${n}_trebi/records`, E = (n) => d(new URLSearchParams(n === void 0 ? {} : { if_revision: String(n) }));
function A(n) {
  return a(v(n));
}
function N(n, r) {
  const o = `${v(n)}/${encodeURIComponent(r)}`, s = (e) => `${o}/${encodeURIComponent(e)}`;
  return {
    list(e = {}) {
      const t = w(e);
      return e.sort?.length && t.set("sort", e.sort.join(",")), e.cursor && t.set("cursor", e.cursor), e.count && t.set("count", "1"), a(o + d(t));
    },
    get: (e) => a(s(e)),
    add: (e, t) => a(o, "POST", { fields: e, id: t?.id }),
    change: (e, t, i) => a(s(e), "PATCH", { fields: t, if_revision: i?.ifRevision }),
    remove: (e, t) => a(s(e) + E(t?.ifRevision), "DELETE"),
    aggregate(e) {
      const t = w(e);
      for (const i of e.group ?? []) t.append("group", i);
      for (const i of e.measure) t.append("measure", i);
      return a(`${o}/aggregate${d(t)}`);
    }
  };
}
const f = 500, R = 3e4, T = 1012, _ = 3e3;
function L(n, r) {
  let o = null, s, e = 0, t = null, i = !1;
  const m = () => {
    if (clearTimeout(s), i || o || document.hidden) return;
    const l = new URLSearchParams();
    t !== null && l.set("after", String(t)), r.records?.length && l.set("records", r.records.join(","));
    const $ = location.protocol === "https:" ? "wss" : "ws", u = new WebSocket(`${$}://${location.host}${n}_trebi/live${d(l)}`);
    o = u, u.onmessage = (h) => {
      const c = JSON.parse(h.data);
      if (c.type === "hello") {
        e = 0, t ??= c.seq;
        return;
      }
      t = c.seq, c.type === "change" ? r.onChange(c) : c.type === "resync" && r.onResync?.(c.seq);
    }, u.onclose = (h) => {
      if (o !== u) return;
      o = null;
      const c = h.code === T && e === 0 ? f + Math.random() * (_ - f) : Math.max(
        f,
        Math.min(R, f * 2 ** e) * (0.5 + Math.random() / 2)
      );
      e++, s = setTimeout(m, c);
    };
  }, p = () => {
    clearTimeout(s);
    const l = o;
    o = null, l?.close(1e3);
  }, g = () => document.hidden ? p() : m();
  return document.addEventListener("visibilitychange", g), m(), {
    close() {
      i = !0, document.removeEventListener("visibilitychange", g), p();
    }
  };
}
export {
  L as live,
  A as recordTypes,
  N as recordsClient
};
