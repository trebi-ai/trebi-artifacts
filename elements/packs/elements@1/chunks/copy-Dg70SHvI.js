import { b as _ } from "./index-h1qMiwQU.js";
import { d as k, f as B } from "./trebi-DcEavdlt.js";
import { HyparquetReader as O } from "./hyparquet-bkZ-6zQv.js";
import { S as R, d as x, o as $ } from "./registry-CERLozQD.js";
const C = 2e3;
class J {
  constructor(t) {
    this.type = t;
  }
  type;
  #s = new URL(`${k() ?? ""}_trebi/snapshots/`, document.baseURI);
  #e = new O(this.#s);
  /** Null: there is no copy to read. */
  #o = null;
  /** The rows of the last query that read them all. */
  #t = null;
  /** Null: there is no copy, so the records route answers. `columns` are those of the type. */
  async query(t, i) {
    t.offset || (this.#o = await this.#n(t.limit === void 0), this.#t = null);
    const s = this.#o;
    if (!s) return null;
    const o = this.type.name;
    this.#e.put(o, {
      v: 1,
      version: s.version,
      as_of: s.as_of,
      rows: s.rows,
      schema: s.schema,
      head: [],
      files: [
        {
          path: s.file.slice(o.length + 1),
          rows: s.rows,
          bytes: s.bytes,
          sha256: ""
        }
      ]
    });
    const r = new R(s.schema), a = !!t.aggregates?.length || !!t.groupBy?.length, l = a ? [] : t.orderBy ?? this.type.sort.split(",").filter(Boolean), w = a ? [...t.groupBy ?? [], ...(t.aggregates ?? []).flatMap((e) => e.column ?? [])] : [
      "id",
      this.type.title,
      ...(t.columns ?? i.map((e) => e.name)).flatMap((e) => [e, `${e}_title`])
    ], m = (e, n, c) => ({
      columns: c,
      rows: e,
      total: n,
      version: s.version,
      asOf: s.as_of,
      copy: !0
    }), f = l[0] === `-${s.sort}`, S = /^(created|updated)_at$/.test(s.sort) || this.type.fields.some((e) => e.name === s.sort && e.required);
    if (l.length === 1 && (l[0] === s.sort || f && S) && !t.search && !Object.keys(t.where ?? {}).length) {
      const e = s.rows - (t.offset ?? 0), n = t.limit ?? s.rows, c = f ? Math.max(0, e - n) : t.offset ?? 0, p = f ? Math.max(0, e - c) : n, { rows: h } = await this.#e.read(o, {
        columns: [...new Set(w)].filter((d) => r.has(d)),
        offset: c,
        limit: p
      });
      return f && h.reverse(), m(this.#r(h), s.rows, i);
    }
    const y = t.search ? this.type.fields.filter((e) => e.type === "text" || e.type === "long_text") : [], g = [
      .../* @__PURE__ */ new Set([
        ...w,
        ...l.map((e) => e.replace(/^-/, "")),
        ...y.map((e) => e.name)
      ])
    ].filter((e) => r.has(e)), b = JSON.stringify([g, t.where, t.search, l]);
    if (this.#t?.key !== b) {
      const e = t.search?.toLowerCase(), n = this.#e.read(o, { columns: g, where: t.where }).then((c) => {
        const p = e ? c.rows.filter(
          (h) => y.some(
            (d) => String(h[d.name] ?? "").toLowerCase().includes(e)
          )
        ) : c.rows;
        return x(this.#r(p), { orderBy: l }, r).rows;
      });
      this.#t = { key: b, rows: n }, n.catch(() => {
        this.#t = null;
      });
    }
    const u = await this.#t.rows;
    if (!a) {
      const e = t.offset ?? 0, n = u.slice(e, t.limit === void 0 ? void 0 : e + t.limit);
      return m(n, u.length, i);
    }
    const v = x(_(u, t.buckets), { ...t, where: void 0 }, r);
    return m(v.rows, v.total, $(t, r));
  }
  /** The values as the records route gives them. */
  #r(t) {
    const { fields: i, title: s } = this.type;
    for (const o of t) {
      for (const r of i) {
        const a = o[r.name];
        typeof a == "string" && (r.type === "money" || r.type === "number" ? o[r.name] = Number(a) : r.type === "tags" && (o[r.name] = JSON.parse(a)));
      }
      o.id !== void 0 && (o.title = o[s] ?? o.id);
    }
    return t;
  }
  async #n(t) {
    const i = new URL(`${this.type.name}.json`, this.#s).href;
    for (; ; ) {
      const s = await fetch(i);
      if (s.status === 404) return null;
      const o = await s.json().catch(() => null);
      if (!s.ok || !o) throw new Error(B(s.status, o).message);
      if (o.file) return o;
      if (!t) return null;
      await new Promise((r) => setTimeout(r, C));
    }
  }
}
export {
  J as RecordsCopy
};
