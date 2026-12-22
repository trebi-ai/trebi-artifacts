import { f as y, a as S } from "./trebi-DcEavdlt.js";
async function a(n, o = "GET", r) {
  let s = 0, e = null;
  try {
    const i = await fetch(n, {
      method: o,
      headers: r && { "content-type": "application/json" },
      body: r && JSON.stringify(r)
    });
    s = i.status, e = await i.json().catch(() => null);
  } catch {
  }
  if (s >= 200 && s < 300 && e !== null) return e;
  const t = y(s, e);
  throw new S(t.code, t.message, t.details);
}
function d(n) {
  const o = n.toString();
  return o ? `?${o}` : "";
}
function w(n) {
  const o = new URLSearchParams();
  for (const { field: r, op: s, value: e } of n.where ?? [])
    o.append("where", `${r}:${s}:${Array.isArray(e) ? e.join("|") : e}`);
  return n.q && o.set("q", n.q), n.limit !== void 0 && o.set("limit", String(n.limit)), o;
}
const v = (n) => `${n}_trebi/records`, E = (n) => d(new URLSearchParams(n === void 0 ? {} : { if_revision: String(n) }));
function A(n) {
  return a(v(n));
}
function N(n, o) {
  const r = `${v(n)}/${encodeURIComponent(o)}`, s = (e) => `${r}/${encodeURIComponent(e)}`;
  return {
    list(e = {}) {
      const t = w(e);
      return e.sort?.length && t.set("sort", e.sort.join(",")), e.cursor && t.set("cursor", e.cursor), e.count && t.set("count", "1"), a(r + d(t));
    },
    get: (e) => a(s(e)),
    add: (e, t) => a(r, "POST", { fields: e, id: t?.id }),
    change: (e, t, i) => a(s(e), "PATCH", { fields: t, if_revision: i?.ifRevision }),
    remove: (e, t) => a(s(e) + E(t?.ifRevision), "DELETE"),
    aggregate(e) {
      const t = w(e);
      for (const i of e.group ?? []) t.append("group", i);
      for (const i of e.measure) t.append("measure", i);
      return a(`${r}/aggregate${d(t)}`);
    }
  };
}
const f = 500, R = 3e4, T = 1012, _ = 3e3;
function L(n, o) {
  let r = null, s, e = 0, t = null, i = !1;
  const m = () => {
    if (clearTimeout(s), i || r || document.hidden) return;
    const l = new URLSearchParams();
    t !== null && l.set("after", String(t)), o.records?.length && l.set("records", o.records.join(","));
    const $ = location.protocol === "https:" ? "wss" : "ws", u = new WebSocket(`${$}://${location.host}${n}_trebi/live${d(l)}`);
    r = u, u.onmessage = (h) => {
      const c = JSON.parse(h.data);
      if (c.type === "hello") {
        e = 0, t ??= c.seq, o.onHello?.(c);
        return;
      }
      t = c.seq, c.type === "change" ? o.onChange(c) : c.type === "resync" && o.onResync?.(c.seq);
    }, u.onclose = (h) => {
      if (r !== u) return;
      r = null;
      const c = h.code === T && e === 0 ? f + Math.random() * (_ - f) : Math.max(
        f,
        Math.min(R, f * 2 ** e) * (0.5 + Math.random() / 2)
      );
      e++, s = setTimeout(m, c);
    };
  }, g = () => {
    clearTimeout(s);
    const l = r;
    r = null, l?.close(1e3);
  }, p = () => document.hidden ? g() : m();
  return document.addEventListener("visibilitychange", p), m(), {
    close() {
      i = !0, document.removeEventListener("visibilitychange", p), g();
    }
  };
}
export {
  L as live,
  A as recordTypes,
  N as recordsClient
};
