import { b as x } from "./index-BX_ZbwXa.js";
import { e as B, a as b } from "./trebi-D0ani3J_.js";
import { S as k, a as D, o as Y, T as $, d as T, b as C } from "./registry-CERLozQD.js";
const I = "—", F = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year"
};
function P(n) {
  const t = new Map(n.split(";").map((r) => r.split("="))), e = F[t.get("FREQ") ?? ""];
  if (!e) return n;
  const s = Number(t.get("INTERVAL") ?? 1);
  return s > 1 ? `Every ${s} ${e}s` : `Every ${e}`;
}
function W(n) {
  if (n > 0 && n < 60) return `${n} s`;
  const t = Math.floor(n / 3600), e = Math.floor(n % 3600 / 60);
  return t ? e ? `${t} h ${e} min` : `${t} h` : `${e} min`;
}
function st(n, t, e) {
  if (n == null || n === "" || Array.isArray(n) && n.length === 0)
    return I;
  switch (t.type) {
    case "money":
      return new Intl.NumberFormat(e, { style: "currency", currency: t.currency }).format(
        Number(n)
      );
    case "number": {
      const s = t.decimals ?? 6, r = new Intl.NumberFormat(e, { maximumFractionDigits: s }).format(Number(n));
      return t.unit ? `${r} ${t.unit}` : r;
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
      return P(String(n));
    case "image":
    case "file":
      return String(n).split("/").pop() ?? "";
    default:
      return String(n);
  }
}
const E = (n) => `${B() ?? ""}_trebi/files/${n}`;
function rt(n) {
  if (n.label) return n.label;
  const t = n.name.replaceAll("_", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const _ = (n) => n.split("/").pop() ?? n;
function j(n, t) {
  const e = `${E(n)}?thumb=1024`;
  if (!customElements.get("t-sheet")) {
    window.open(e, "_blank", "noopener");
    return;
  }
  const s = document.createElement("t-sheet");
  s.setAttribute("heading", t);
  const r = document.createElement("img");
  r.src = e, r.alt = t, r.style.cssText = "display: block; max-width: 100%; max-height: 70dvh; margin: auto;", s.append(r), s.addEventListener("close", () => s.remove()), document.body.append(s), s.show();
}
function U(n, t, e = _(n), s) {
  const r = document.createElement("img");
  return r.src = `${E(n)}?thumb=256`, r.alt = t, r.loading = "lazy", r.addEventListener("error", () => r.replaceWith(e)), r.addEventListener("click", (i) => {
    i.preventDefault(), i.stopPropagation(), j(n, t);
  }), r;
}
function V(n, t = _(n)) {
  const e = document.createElement("a");
  return e.href = E(n), e.target = "_blank", e.rel = "noopener", e.textContent = t, e.addEventListener("click", (s) => s.stopPropagation()), e;
}
function it(n, t, e) {
  return typeof t != "string" || !t ? null : n.type === "image" ? U(t, e) : n.type === "file" ? V(t) : null;
}
function G(n) {
  const { id: t, revision: e, title: s, created_at: r, updated_at: i } = n;
  return { ...n.fields, id: t, revision: e, title: s, created_at: r, updated_at: i };
}
const H = 500, J = 1e3, Q = 1e4, w = 100, z = 25e3;
function L(n) {
  const t = n instanceof b ? n.details?.fields : void 0;
  if (!Array.isArray(t)) throw n;
  const e = n;
  throw new b(e.code, e.message, {
    ...e.details,
    fields: t.map((s) => ({
      ...s,
      field: s.field.replace(/^fields\./, "")
    }))
  });
}
const M = /* @__PURE__ */ new WeakMap();
class v extends EventTarget {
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
    let s = M.get(e);
    return s || (s = new v(t, e), M.set(e, s)), s;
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
    const e = (await this.types()).find((s) => s.name === t);
    if (!e) throw new b("not_found", `There is no record type ${t}`);
    return e;
  }
  /** The client of a type. A write through it sends `change` at once. */
  client(t) {
    const e = this.runtime.records(t);
    if (!e) throw new Error("Records need an app page");
    const s = (r, i) => (this.#r({ type: t, action: r, id: i.id }), i);
    return {
      ...e,
      add: async (r, i) => s("added", await e.add(r, i).catch(L)),
      change: async (r, i, o) => s("changed", await e.change(r, i, o).catch(L)),
      remove: async (r, i) => s("removed", await e.remove(r, i))
    };
  }
  /** The titles of records by id. An id with no record is absent. */
  async titles(t, e) {
    const s = this.client(t), r = /* @__PURE__ */ new Map();
    for (let i = 0; i < e.length; i += w) {
      const o = await s.list({
        where: [{ field: "id", op: "in", value: e.slice(i, i + w) }],
        limit: w
      });
      for (const u of o.items) r.set(u.id, u.title);
    }
    return r;
  }
  /** The rows with the title of its record in place of each link of these fields. */
  async named(t, e, s) {
    const r = (await this.type(t)).fields.filter(
      (o) => o.type === "link" && o.to && s.includes(o.name)
    );
    let i = e.rows;
    for (const { name: o, to: u } of r) {
      const h = [...new Set(i.flatMap((a) => a[o] ? [String(a[o])] : []))], d = await this.titles(u, h), p = /* @__PURE__ */ new Map(), m = /* @__PURE__ */ new Map();
      for (const a of h) {
        const g = d.get(a) ?? a, y = (m.get(g) ?? 0) + 1;
        m.set(g, y), p.set(a, y > 1 ? `${g} (${y})` : g);
      }
      i = i.map((a) => a[o] ? { ...a, [o]: p.get(String(a[o])) ?? null } : a);
    }
    return { ...e, rows: i };
  }
  // The first listener opens the live connection of the page.
  addEventListener(t, e, s) {
    super.addEventListener(t, e, s), t === "change" && this.#i();
  }
  #i() {
    if (this.#n !== void 0 || (this.#n = this.runtime.live({
      onHello: (e) => this.#o(e),
      onChange: (e) => this.#r({ type: e.record ?? "", action: e.action ?? "changed", id: e.id }),
      onResync: () => this.#s()
    }), !this.#n)) return;
    let t = this.doc.hidden;
    this.doc.addEventListener("visibilitychange", () => {
      t && !this.doc.hidden && this.#s(), t = this.doc.hidden;
    });
  }
  // A new version of the app can have other types.
  #o(t) {
    this.#e === void 0 || t.app_version === this.#e || (this.#e = t.app_version, this.#t = null, this.#s());
  }
  #s() {
    this.#r({ type: "", action: "reload" });
  }
  #r(t) {
    this.dispatchEvent(new CustomEvent("change", { detail: t }));
  }
}
const K = {
  number: "float64",
  money: "float64",
  duration: "int64",
  yes_no: "bool",
  date: "date",
  datetime: "timestamp"
}, X = (n) => ({
  name: n.name,
  type: K[n.type] ?? "string"
});
function Z(n) {
  const t = [];
  for (const [e, s] of Object.entries(n))
    if (Array.isArray(s)) {
      if (s.length === 0) return null;
      t.push({ field: e, op: "in", value: s.map(String) });
    } else s === null ? t.push({ field: e, op: "empty", value: !0 }) : typeof s == "object" ? (s.gte !== void 0 && s.gte !== null && t.push({ field: e, op: "gte", value: s.gte }), s.lt !== void 0 && s.lt !== null && t.push({ field: e, op: "lt", value: s.lt })) : t.push({ field: e, op: "eq", value: s });
  return t;
}
const A = (n) => n.column ? `${n.fn}(${n.column})` : n.fn, q = (n) => (n.groupBy?.length ?? 0) <= 2 && (n.aggregates?.length ?? 0) <= 5 && (n.aggregates ?? []).every(
  (t) => t.fn === "count" ? !t.column : t.fn !== "distinct" && !!t.column
), O = /* @__PURE__ */ new WeakMap();
class N extends EventTarget {
  constructor(t, e, s) {
    super(), this.hub = t, this.name = e, this.where = s, t.addEventListener("change", (r) => {
      const { type: i, action: o } = r.detail;
      o !== "reload" && i !== e || (this.#t.clear(), this.#e = null, this.dispatchEvent(new Event("change")));
    });
  }
  hub;
  name;
  where;
  server = { sort: !0, search: !0 };
  /** Where each list query stopped. */
  #t = /* @__PURE__ */ new Map();
  #e = null;
  /** One store for each document, type, and `where`. */
  static of(t, e, s) {
    const r = v.of(t.ownerDocument);
    let i = O.get(r);
    i || (i = /* @__PURE__ */ new Map(), O.set(r, i));
    const o = JSON.stringify([e, s]);
    let u = i.get(o);
    return u || (u = new N(r, e, s), i.set(o, u)), u;
  }
  async query(t = {}) {
    const e = await this.hub.type(this.name), s = e.fields.map(X), r = new k([
      ...s,
      { name: "created_at", type: "timestamp" },
      { name: "updated_at", type: "timestamp" }
    ]), i = D(this.where, t.where), o = Z(i), u = { where: o ?? [], q: t.search }, h = (c, l, f) => ({
      columns: f,
      rows: c,
      total: l,
      version: 0,
      asOf: (/* @__PURE__ */ new Date()).toISOString()
    }), d = !!t.aggregates?.length || !!t.groupBy?.length, p = !d || !q(t) || Object.keys(t.buckets ?? {}).some(
      (c) => !e.fields.some((l) => l.name === c && l.type === "date")
    );
    if (t.copy && p && o && e.count > z) {
      this.#e ??= import("./copy-CK0t_kDD.js").then((l) => new l.RecordsCopy(e));
      const c = await (await this.#e).query({ ...t, where: i }, s);
      if (c) return c;
    }
    if (!d) {
      if (!o) return h([], 0, s);
      const c = t.orderBy?.slice(0, 3), { rows: l, total: f } = await this.#n({ ...u, sort: c }, t.offset ?? 0, t.limit);
      return h(l, f, s);
    }
    const m = Y(t, r);
    if (!o || p) {
      const c = o ? await this.#n(u, 0) : { rows: [], more: !1 };
      if (c.more) throw new $();
      const l = x(c.rows, t.buckets), f = T(l, { ...t, where: void 0 }, r);
      return h(f.rows, f.total, m);
    }
    const a = t.aggregates ?? [], g = await this.hub.client(this.name).aggregate({
      ...u,
      group: t.groupBy?.map((c) => t.buckets?.[c] ? `${c}:${t.buckets[c]}` : c),
      measure: a.length ? a.map(A) : ["count"],
      limit: J
    });
    if (g.truncated) throw new $();
    const y = g.groups.map(
      (c) => Object.fromEntries([
        ...(t.groupBy ?? []).map((l) => [l, c.key[l] ?? null]),
        ...a.map((l) => [C(l), c.values[A(l)] ?? null])
      ])
    ), R = { orderBy: t.orderBy, limit: t.limit, offset: t.offset }, S = T(y, R, new k(m));
    return h(S.rows, S.total, m);
  }
  // The route has a cursor and no offset. An offset where the last read of this query stopped
  // goes on from there. Each other offset reads from the start.
  async #n(t, e, s = Q) {
    const r = JSON.stringify(t), i = this.#t.get(r), o = e > 0 && i?.given === e ? i : null, u = this.hub.client(this.name), h = [];
    let d = o?.cursor, p = o?.total, m = o ? 0 : e;
    if (!o || d)
      do {
        const a = await u.list({
          ...t,
          limit: Math.min(H, m + s - h.length),
          cursor: d,
          count: !d
        });
        p ??= a.total, h.push(...a.items.slice(m).map(G)), m = Math.max(0, m - a.items.length), d = a.next_cursor;
      } while (d && h.length < s);
    return this.#t.set(r, { given: e + h.length, cursor: d, total: p }), { rows: h, total: p, more: !!d };
  }
  // A t-param does not filter records.
  setFilter() {
  }
  filters() {
    return [];
  }
}
export {
  v as RecordsHub,
  N as RecordsStore,
  rt as fieldLabel,
  st as fieldText,
  it as fileValue,
  G as rowOf
};
