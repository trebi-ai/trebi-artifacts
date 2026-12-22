import { b as Y } from "./index-SrEAi_Dk.js";
import { a as w } from "./trebi-CGSO3P42.js";
import { S, a as B, o as D, T, d as O, b as I } from "./registry-B2c84JKF.js";
const F = "—", C = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year"
};
function j(n) {
  const t = new Map(n.split(";").map((i) => i.split("="))), e = C[t.get("FREQ") ?? ""];
  if (!e) return n;
  const r = Number(t.get("INTERVAL") ?? 1);
  return r > 1 ? `Every ${r} ${e}s` : `Every ${e}`;
}
function W(n) {
  if (n > 0 && n < 60) return `${n} s`;
  const t = Math.floor(n / 3600), e = Math.floor(n % 3600 / 60);
  return t ? e ? `${t} h ${e} min` : `${t} h` : `${e} min`;
}
function q(n, t, e) {
  if (n == null || n === "" || Array.isArray(n) && n.length === 0)
    return F;
  switch (t.type) {
    case "money":
      return new Intl.NumberFormat(e, { style: "currency", currency: t.currency }).format(
        Number(n)
      );
    case "number": {
      const r = t.decimals ?? 6, i = new Intl.NumberFormat(e, { maximumFractionDigits: r }).format(Number(n));
      return t.unit ? `${i} ${t.unit}` : i;
    }
    case "duration":
      return W(Number(n));
    case "date":
      return new Intl.DateTimeFormat(e, { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(String(n))
      );
    case "datetime":
      return new Intl.DateTimeFormat(e, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(String(n))
      );
    case "yes_no":
      return n === !0 || n === "true" ? "Yes" : "No";
    case "tags":
      return Array.isArray(n) ? n.join(", ") : String(n);
    case "repeat":
      return j(String(n));
    case "image":
    case "file":
      return String(n).split("/").pop() ?? "";
    default:
      return String(n);
  }
}
function tt(n) {
  if (n.label) return n.label;
  const t = n.name.replaceAll("_", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function P(n) {
  const { id: t, revision: e, title: r, created_at: i, updated_at: s } = n;
  return { ...n.fields, id: t, revision: e, title: r, created_at: i, updated_at: s };
}
const U = 500, V = 1e3, G = 1e4, y = 100;
function A(n) {
  const t = n instanceof w ? n.details?.fields : void 0;
  if (!Array.isArray(t)) throw n;
  const e = n;
  throw new w(e.code, e.message, {
    ...e.details,
    fields: t.map((r) => ({
      ...r,
      field: r.field.replace(/^fields\./, "")
    }))
  });
}
const M = /* @__PURE__ */ new WeakMap();
class b extends EventTarget {
  constructor(t, e) {
    super(), this.doc = t, this.runtime = e;
  }
  doc;
  runtime;
  #t = null;
  #e;
  #n;
  /** The hub of a document. */
  static of(t) {
    const e = t.defaultView?.trebi;
    if (!e) throw new Error("Records need an app page");
    let r = M.get(e);
    return r || (r = new b(t, e), M.set(e, r)), r;
  }
  types() {
    if (!this.#t) {
      const t = this.runtime.recordTypes().then((e) => (this.#e = e.app_version, e.types));
      t.catch(() => {
        this.#t = null;
      }), this.#t = t;
    }
    return this.#t;
  }
  async type(t) {
    const e = (await this.types()).find((r) => r.name === t);
    if (!e) throw new w("not_found", `There is no record type ${t}`);
    return e;
  }
  /** The client of a type. A write through it sends `change` at once. */
  client(t) {
    const e = this.runtime.records(t);
    if (!e) throw new Error("Records need an app page");
    const r = (i, s) => (this.#s({ type: t, action: i, id: s.id }), s);
    return {
      ...e,
      add: async (i, s) => r("added", await e.add(i, s).catch(A)),
      change: async (i, s, o) => r("changed", await e.change(i, s, o).catch(A)),
      remove: async (i, s) => r("removed", await e.remove(i, s))
    };
  }
  /** The titles of records by id. An id with no record is absent. */
  async titles(t, e) {
    const r = this.client(t), i = /* @__PURE__ */ new Map();
    for (let s = 0; s < e.length; s += y) {
      const o = await r.list({
        where: [{ field: "id", op: "in", value: e.slice(s, s + y) }],
        limit: y
      });
      for (const c of o.items) i.set(c.id, c.title);
    }
    return i;
  }
  // The first listener opens the live connection of the page.
  addEventListener(t, e, r) {
    super.addEventListener(t, e, r), t === "change" && this.#i();
  }
  #i() {
    if (this.#n !== void 0 || (this.#n = this.runtime.live({
      onHello: (e) => this.#o(e),
      onChange: (e) => this.#s({ type: e.record ?? "", action: e.action ?? "changed", id: e.id }),
      onResync: () => this.#r()
    }), !this.#n)) return;
    let t = this.doc.hidden;
    this.doc.addEventListener("visibilitychange", () => {
      t && !this.doc.hidden && this.#r(), t = this.doc.hidden;
    });
  }
  // A new version of the app can have other types.
  #o(t) {
    this.#e === void 0 || t.app_version === this.#e || (this.#e = t.app_version, this.#t = null, this.#r());
  }
  #r() {
    this.#s({ type: "", action: "reload" });
  }
  #s(t) {
    this.dispatchEvent(new CustomEvent("change", { detail: t }));
  }
}
const H = {
  number: "float64",
  money: "float64",
  duration: "int64",
  yes_no: "bool",
  date: "date",
  datetime: "timestamp"
}, J = (n) => ({
  name: n.name,
  type: H[n.type] ?? "string"
});
function Q(n) {
  const t = [];
  for (const [e, r] of Object.entries(n))
    if (Array.isArray(r)) {
      if (r.length === 0) return null;
      t.push({ field: e, op: "in", value: r.map(String) });
    } else r === null ? t.push({ field: e, op: "empty", value: !0 }) : typeof r == "object" ? (r.gte !== void 0 && r.gte !== null && t.push({ field: e, op: "gte", value: r.gte }), r.lt !== void 0 && r.lt !== null && t.push({ field: e, op: "lt", value: r.lt })) : t.push({ field: e, op: "eq", value: r });
  return t;
}
const $ = (n) => n.column ? `${n.fn}(${n.column})` : n.fn, K = (n) => (n.groupBy?.length ?? 0) <= 2 && (n.aggregates?.length ?? 0) <= 5 && (n.aggregates ?? []).every(
  (t) => t.fn === "count" ? !t.column : t.fn !== "distinct" && !!t.column
), k = /* @__PURE__ */ new WeakMap();
class N extends EventTarget {
  constructor(t, e, r) {
    super(), this.hub = t, this.name = e, this.where = r, t.addEventListener("change", (i) => {
      const { type: s, action: o } = i.detail;
      o !== "reload" && s !== e || (this.#t.clear(), this.dispatchEvent(new Event("change")));
    });
  }
  hub;
  name;
  where;
  server = { sort: !0, search: !0 };
  /** Where each list query stopped. */
  #t = /* @__PURE__ */ new Map();
  /** One store for each document, type, and `where`. */
  static of(t, e, r) {
    const i = b.of(t.ownerDocument);
    let s = k.get(i);
    s || (s = /* @__PURE__ */ new Map(), k.set(i, s));
    const o = JSON.stringify([e, r]);
    let c = s.get(o);
    return c || (c = new N(i, e, r), s.set(o, c)), c;
  }
  async query(t = {}) {
    const e = await this.hub.type(this.name), r = e.fields.map(J), i = new S([
      ...r,
      { name: "created_at", type: "timestamp" },
      { name: "updated_at", type: "timestamp" }
    ]), s = Q(B(this.where, t.where)), o = { where: s ?? [], q: t.search }, c = (a, u, p) => ({
      columns: p,
      rows: a,
      total: u,
      version: 0,
      asOf: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (!t.aggregates?.length && !t.groupBy?.length) {
      if (!s) return c([], 0, r);
      const a = t.orderBy?.slice(0, 3), { rows: u, total: p } = await this.#e({ ...o, sort: a }, t.offset ?? 0, t.limit);
      return c(u, p, r);
    }
    const h = D(t, i), l = Object.entries(t.buckets ?? {}), f = l.every(
      ([a]) => e.fields.some((u) => u.name === a && u.type === "date")
    );
    if (!s || !K(t) || !f) {
      const a = s ? await this.#e(o, 0) : { rows: [], more: !1 };
      if (a.more) throw new T();
      const u = l.length ? a.rows.map((R) => {
        const g = { ...R };
        for (const [v, x] of l) g[v] = Y(g[v], x);
        return g;
      }) : a.rows, p = O(u, { ...t, where: void 0 }, i);
      return c(p.rows, p.total, h);
    }
    const d = t.aggregates ?? [], m = await this.hub.client(this.name).aggregate({
      ...o,
      group: t.groupBy?.map((a) => t.buckets?.[a] ? `${a}:${t.buckets[a]}` : a),
      measure: d.length ? d.map($) : ["count"],
      limit: V
    });
    if (m.truncated) throw new T();
    const L = m.groups.map(
      (a) => Object.fromEntries([
        ...(t.groupBy ?? []).map((u) => [u, a.key[u] ?? null]),
        ...d.map((u) => [I(u), a.values[$(u)] ?? null])
      ])
    ), _ = { orderBy: t.orderBy, limit: t.limit, offset: t.offset }, E = O(L, _, new S(h));
    return c(E.rows, E.total, h);
  }
  // The route has a cursor and no offset. An offset where the last read of this query stopped
  // goes on from there. Each other offset reads from the start.
  async #e(t, e, r = G) {
    const i = JSON.stringify(t), s = this.#t.get(i), o = e > 0 && s?.given === e ? s : null, c = this.hub.client(this.name), h = [];
    let l = o?.cursor, f = o?.total, d = o ? 0 : e;
    if (!o || l)
      do {
        const m = await c.list({
          ...t,
          limit: Math.min(U, d + r - h.length),
          cursor: l,
          count: !l
        });
        f ??= m.total, h.push(...m.items.slice(d).map(P)), d = Math.max(0, d - m.items.length), l = m.next_cursor;
      } while (l && h.length < r);
    return this.#t.set(i, { given: e + h.length, cursor: l, total: f }), { rows: h, total: f, more: !!l };
  }
  // A t-param does not filter records.
  setFilter() {
  }
  filters() {
    return [];
  }
}
export {
  b as RecordsHub,
  N as RecordsStore,
  tt as fieldLabel,
  q as fieldText,
  P as rowOf
};
