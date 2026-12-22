import { b as x } from "./index-DYf2EcIc.js";
import { d as B, a as y } from "./trebi-DcEavdlt.js";
import { S, a as D, o as Y, T as k, d as T, b as C } from "./registry-CERLozQD.js";
const I = "—", F = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year"
};
function P(n) {
  const t = new Map(n.split(";").map((s) => s.split("="))), e = F[t.get("FREQ") ?? ""];
  if (!e) return n;
  const r = Number(t.get("INTERVAL") ?? 1);
  return r > 1 ? `Every ${r} ${e}s` : `Every ${e}`;
}
function W(n) {
  if (n > 0 && n < 60) return `${n} s`;
  const t = Math.floor(n / 3600), e = Math.floor(n % 3600 / 60);
  return t ? e ? `${t} h ${e} min` : `${t} h` : `${e} min`;
}
function rt(n, t, e) {
  if (n == null || n === "" || Array.isArray(n) && n.length === 0)
    return I;
  switch (t.type) {
    case "money":
      return new Intl.NumberFormat(e, { style: "currency", currency: t.currency }).format(
        Number(n)
      );
    case "number": {
      const r = t.decimals ?? 6, s = new Intl.NumberFormat(e, { maximumFractionDigits: r }).format(Number(n));
      return t.unit ? `${s} ${t.unit}` : s;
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
const w = (n) => `${B() ?? ""}_trebi/files/${n}`;
function st(n) {
  if (n.label) return n.label;
  const t = n.name.replaceAll("_", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const O = (n) => n.split("/").pop() ?? n;
function j(n, t) {
  const e = `${w(n)}?thumb=1024`;
  if (!customElements.get("t-sheet")) {
    window.open(e, "_blank", "noopener");
    return;
  }
  const r = document.createElement("t-sheet");
  r.setAttribute("heading", t);
  const s = document.createElement("img");
  s.src = e, s.alt = t, s.style.cssText = "display: block; max-width: 100%; max-height: 70dvh; margin: auto;", r.append(s), r.addEventListener("close", () => r.remove()), document.body.append(r), r.show();
}
function U(n, t, e = O(n), r) {
  const s = document.createElement("img");
  return s.src = `${w(n)}?thumb=256`, s.alt = t, s.loading = "lazy", s.addEventListener("error", () => s.replaceWith(e)), s.addEventListener("click", (i) => {
    i.preventDefault(), i.stopPropagation(), j(n, t);
  }), s;
}
function V(n, t = O(n)) {
  const e = document.createElement("a");
  return e.href = w(n), e.target = "_blank", e.rel = "noopener", e.textContent = t, e.addEventListener("click", (r) => r.stopPropagation()), e;
}
function it(n, t, e) {
  return typeof t != "string" || !t ? null : n.type === "image" ? U(t, e) : n.type === "file" ? V(t) : null;
}
function G(n) {
  const { id: t, revision: e, title: r, created_at: s, updated_at: i } = n;
  return { ...n.fields, id: t, revision: e, title: r, created_at: s, updated_at: i };
}
const H = 500, J = 1e3, Q = 1e4, f = 100, z = 25e3;
function $(n) {
  const t = n instanceof y ? n.details?.fields : void 0;
  if (!Array.isArray(t)) throw n;
  const e = n;
  throw new y(e.code, e.message, {
    ...e.details,
    fields: t.map((r) => ({
      ...r,
      field: r.field.replace(/^fields\./, "")
    }))
  });
}
const L = /* @__PURE__ */ new WeakMap();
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
    let r = L.get(e);
    return r || (r = new b(t, e), L.set(e, r)), r;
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
    if (!e) throw new y("not_found", `There is no record type ${t}`);
    return e;
  }
  /** The client of a type. A write through it sends `change` at once. */
  client(t) {
    const e = this.runtime.records(t);
    if (!e) throw new Error("Records need an app page");
    const r = (s, i) => (this.#s({ type: t, action: s, id: i.id }), i);
    return {
      ...e,
      add: async (s, i) => r("added", await e.add(s, i).catch($)),
      change: async (s, i, o) => r("changed", await e.change(s, i, o).catch($)),
      remove: async (s, i) => r("removed", await e.remove(s, i))
    };
  }
  /** The titles of records by id. An id with no record is absent. */
  async titles(t, e) {
    const r = this.client(t), s = /* @__PURE__ */ new Map();
    for (let i = 0; i < e.length; i += f) {
      const o = await r.list({
        where: [{ field: "id", op: "in", value: e.slice(i, i + f) }],
        limit: f
      });
      for (const u of o.items) s.set(u.id, u.title);
    }
    return s;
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
  for (const [e, r] of Object.entries(n))
    if (Array.isArray(r)) {
      if (r.length === 0) return null;
      t.push({ field: e, op: "in", value: r.map(String) });
    } else r === null ? t.push({ field: e, op: "empty", value: !0 }) : typeof r == "object" ? (r.gte !== void 0 && r.gte !== null && t.push({ field: e, op: "gte", value: r.gte }), r.lt !== void 0 && r.lt !== null && t.push({ field: e, op: "lt", value: r.lt })) : t.push({ field: e, op: "eq", value: r });
  return t;
}
const A = (n) => n.column ? `${n.fn}(${n.column})` : n.fn, q = (n) => (n.groupBy?.length ?? 0) <= 2 && (n.aggregates?.length ?? 0) <= 5 && (n.aggregates ?? []).every(
  (t) => t.fn === "count" ? !t.column : t.fn !== "distinct" && !!t.column
), M = /* @__PURE__ */ new WeakMap();
class _ extends EventTarget {
  constructor(t, e, r) {
    super(), this.hub = t, this.name = e, this.where = r, t.addEventListener("change", (s) => {
      const { type: i, action: o } = s.detail;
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
  static of(t, e, r) {
    const s = b.of(t.ownerDocument);
    let i = M.get(s);
    i || (i = /* @__PURE__ */ new Map(), M.set(s, i));
    const o = JSON.stringify([e, r]);
    let u = i.get(o);
    return u || (u = new _(s, e, r), i.set(o, u)), u;
  }
  async query(t = {}) {
    const e = await this.hub.type(this.name), r = e.fields.map(X), s = new S([
      ...r,
      { name: "created_at", type: "timestamp" },
      { name: "updated_at", type: "timestamp" }
    ]), i = D(this.where, t.where), o = Z(i), u = { where: o ?? [], q: t.search }, l = (a, c, g) => ({
      columns: g,
      rows: a,
      total: c,
      version: 0,
      asOf: (/* @__PURE__ */ new Date()).toISOString()
    }), h = !!t.aggregates?.length || !!t.groupBy?.length, p = !h || !q(t) || Object.keys(t.buckets ?? {}).some(
      (a) => !e.fields.some((c) => c.name === a && c.type === "date")
    );
    if (t.copy && p && o && e.count > z) {
      this.#e ??= import("./copy-kI22Zxfc.js").then((c) => new c.RecordsCopy(e));
      const a = await (await this.#e).query({ ...t, where: i }, r);
      if (a) return a;
    }
    if (!h) {
      if (!o) return l([], 0, r);
      const a = t.orderBy?.slice(0, 3), { rows: c, total: g } = await this.#n({ ...u, sort: a }, t.offset ?? 0, t.limit);
      return l(c, g, r);
    }
    const d = Y(t, s);
    if (!o || p) {
      const a = o ? await this.#n(u, 0) : { rows: [], more: !1 };
      if (a.more) throw new k();
      const c = x(a.rows, t.buckets), g = T(c, { ...t, where: void 0 }, s);
      return l(g.rows, g.total, d);
    }
    const m = t.aggregates ?? [], E = await this.hub.client(this.name).aggregate({
      ...u,
      group: t.groupBy?.map((a) => t.buckets?.[a] ? `${a}:${t.buckets[a]}` : a),
      measure: m.length ? m.map(A) : ["count"],
      limit: J
    });
    if (E.truncated) throw new k();
    const N = E.groups.map(
      (a) => Object.fromEntries([
        ...(t.groupBy ?? []).map((c) => [c, a.key[c] ?? null]),
        ...m.map((c) => [C(c), a.values[A(c)] ?? null])
      ])
    ), R = { orderBy: t.orderBy, limit: t.limit, offset: t.offset }, v = T(N, R, new S(d));
    return l(v.rows, v.total, d);
  }
  // The route has a cursor and no offset. An offset where the last read of this query stopped
  // goes on from there. Each other offset reads from the start.
  async #n(t, e, r = Q) {
    const s = JSON.stringify(t), i = this.#t.get(s), o = e > 0 && i?.given === e ? i : null, u = this.hub.client(this.name), l = [];
    let h = o?.cursor, p = o?.total, d = o ? 0 : e;
    if (!o || h)
      do {
        const m = await u.list({
          ...t,
          limit: Math.min(H, d + r - l.length),
          cursor: h,
          count: !h
        });
        p ??= m.total, l.push(...m.items.slice(d).map(G)), d = Math.max(0, d - m.items.length), h = m.next_cursor;
      } while (h && l.length < r);
    return this.#t.set(s, { given: e + l.length, cursor: h, total: p }), { rows: l, total: p, more: !!h };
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
  _ as RecordsStore,
  st as fieldLabel,
  rt as fieldText,
  it as fileValue,
  G as rowOf
};
