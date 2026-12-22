import { loadRecords as O } from "/_t/elements@1/index.js";
import { f as w, r as m, T as E } from "./chunks/index-RRk_2PBi.js";
class p extends Error {
  constructor(t, i) {
    super(i), this.path = t, this.name = "ViewError";
  }
  path;
}
const x = (e) => e.id ?? e.name.trim().toLowerCase().replace(/\s+/g, "-"), S = { count: "count", sum: "sum", avg: "mean", min: "min", max: "max" }, $ = ["day", "week", "month", "year"], y = ["date", "datetime"], v = ["number", "money", "duration"], D = ["long_text", "image", "file"];
function f(e, t, i, n) {
  const r = e.fields.find((o) => o.name === t);
  if (!r) throw new p(i, `${e.name} has no field ${t}`);
  if (n && !n.includes(r.type))
    throw new p(i, `${t} must be a ${n.join(" or ")} field`);
  return r;
}
function g(e, t) {
  const i = e.fields.filter(
    (r) => r.name !== e.title && !t.includes(r.name) && !D.includes(r.type)
  ), n = i.find((r) => r.type === "money");
  return { value: n?.name, other: i.filter((r) => r !== n).map((r) => r.name) };
}
function A(e) {
  const t = {};
  for (const [i, n] of Object.entries(e))
    n !== void 0 && n !== "" && (t[i] = typeof n == "string" ? n : JSON.stringify(n));
  return t;
}
function T(e, t) {
  if (e.type === "custom") return { tag: e.element, attrs: {} };
  if (!t) throw new p("record", `There is no record type ${e.record}`);
  const i = `#/${encodeURIComponent(x(e))}/{id}`, n = (r, o) => ({
    tag: r,
    attrs: A({ records: e.record, ...o })
  });
  switch (e.type) {
    case "list": {
      const { sort: r, where: o } = e;
      if (e.columns) {
        const d = e.columns.map((l) => typeof l == "string" ? { field: l } : l);
        for (const l of d)
          l.field !== "created_at" && l.field !== "updated_at" && f(t, l.field, "columns");
        return n("t-table", { columns: d, sort: r, where: o, layout: "auto" });
      }
      e.group && f(t, e.group, "group");
      const { value: s, other: a } = g(t, [e.group]), h = a.slice(0, 3);
      return n("t-list", {
        sort: r,
        where: o,
        group: e.group,
        "meta-fields": h.length ? h : void 0,
        "value-field": s,
        href: i
      });
    }
    case "gallery": {
      e.image && f(t, e.image, "image", ["image"]);
      const { value: r, other: o } = g(t, []);
      return n("t-cards", {
        "image-field": e.image,
        "subtitle-field": o[0],
        "value-field": r,
        sort: e.sort,
        where: e.where,
        href: i
      });
    }
    case "calendar": {
      f(t, e.date, "date", y), e.end && f(t, e.end, "end", y);
      const { value: r, other: o } = g(t, [e.date, e.end]);
      return n("t-calendar", {
        "date-field": e.date,
        "end-field": e.end,
        "subtitle-field": r ?? o[0],
        where: e.where,
        href: i
      });
    }
    case "board": {
      f(t, e.column, "column", ["choice"]);
      const { value: r, other: o } = g(t, [e.column]);
      return n("t-board", {
        "column-field": e.column,
        "subtitle-field": o[0] ?? r,
        sort: e.sort,
        where: e.where,
        href: i
      });
    }
    case "chart":
      return n("t-chart", { spec: I(e, t), where: e.where });
    case "form":
      for (const r of e.fields ?? [])
        f(t, typeof r == "string" ? r : r.name, "fields");
      return n("t-record-form", { fields: e.fields });
  }
}
const N = (e) => e.type === "money" ? { format: `money:${e.currency ?? "USD"}` } : {};
function I(e, t) {
  const [i = "", n] = e.x.split(":"), r = f(t, i, "x", n ? y : void 0);
  if (n && !$.includes(n))
    throw new p("x", `The unit of x is one of ${$.join(", ")}`);
  const o = /^(count|sum|avg|min|max)(?:\((\w*)\))?$/.exec(e.y), s = o?.[1];
  if (!s || s !== "count" && !o?.[2])
    throw new p("y", "y is count(), or sum, avg, min, or max of a field");
  const a = s === "count" ? null : f(t, o?.[2], "y", v), h = e.series ? f(t, e.series, "series") : null, d = y.includes(r.type);
  return {
    mark: e.mark ?? (d ? "line" : "bar"),
    x: {
      field: r.name,
      title: w(r),
      ...d && { type: "temporal" },
      ...n && { timeUnit: n }
    },
    // Each record has an id, so a count reads it.
    y: a ? { field: a.name, aggregate: S[s], title: w(a), ...N(a) } : { field: "id", aggregate: "count", title: "Count" },
    ...h && { color: { field: h.name, title: w(h) } }
  };
}
const R = {
  list: "list",
  gallery: "layout-grid",
  calendar: "calendar",
  board: "board",
  chart: "chart-column",
  form: "form",
  custom: "circle"
}, U = `
.trebi-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
.trebi-bar h2 { flex: 1; min-width: 0; margin: 0; font-size: 16px; overflow-wrap: anywhere; }
.trebi-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 16px; }
.trebi-error { color: var(--t-fail); }
t-table { --t-table-height: calc(100dvh - 200px); }
`;
function c(e, t, ...i) {
  const n = document.createElement(e);
  for (const [r, o] of Object.entries(t)) n.setAttribute(r, o);
  return n.append(...i), n;
}
const b = (e) => e instanceof Error ? e.message : String(e), L = (e, t) => c("t-empty", { heading: e, text: t });
class j {
  constructor(t, i) {
    this.hub = i, this.#i = new Map(t.views.map((r) => [x(r), r])), this.app.setAttribute("title", t.title), t.icon && this.app.setAttribute("icon", t.icon);
    const n = [...this.#i].map(([r, o]) => ({
      id: r,
      label: o.name,
      icon: o.icon ?? R[o.type]
    }));
    this.app.setAttribute("nav", JSON.stringify(n)), this.app.append(this.#s, this.#n, this.#e, this.#t, this.#r), this.app.addEventListener("route", () => {
      this.show();
    }), this.#n.addEventListener("open", (r) => {
      const { id: o, key: s } = r.detail;
      r.preventDefault(), this.app.navigate({ id: o ?? s });
    }), this.#t.addEventListener("close", (r) => {
      r.detail?.reason !== "api" && this.#d();
    });
  }
  hub;
  app = c("t-app", {});
  #n = c("div", {});
  #e = c("div", { slot: "detail", hidden: "" });
  #s = c("t-action", { slot: "actions", icon: "plus", variant: "primary" }, "Add");
  #t = c("t-sheet", {});
  #r = c("t-sheet", { heading: "Delete" });
  #i;
  #o = null;
  #a = "";
  #c = "";
  async show() {
    const t = this.app.route, i = this.#i.get(t.view);
    if (i && i !== this.#o) {
      this.#o = i, this.#n.replaceChildren();
      const o = await this.#h(i);
      if (this.#o !== i) return;
      this.#n.replaceChildren(...o);
    }
    const n = this.#o;
    this.#s.hidden = !n?.record || n.type === "form", n && this.#s.setAttribute("href", m({ view: x(n), mode: "new" }));
    const r = i ? i.record : t.view;
    await this.#p(t, r), await this.#g(t, i, r);
  }
  async #h(t) {
    try {
      if (t.type === "custom") return [await this.#u(t)];
      const i = await this.hub.type(t.record), { tag: n, attrs: r } = T(t, i), o = c(n, r);
      if (t.type === "form")
        return o.addEventListener("saved", (a) => this.#l(a)), [o];
      if (t.type !== "chart" || !t.kpis?.length) return [o];
      const s = t.kpis.map((a) => this.#f(t.record, i, { ...t.where }, a));
      return [c("div", { class: "trebi-tiles" }, ...s), o];
    } catch (i) {
      return [L("This view did not load", b(i))];
    }
  }
  #f(t, i, n, r) {
    const { where: o, ...s } = r, a = /\((\w+)\)/.exec(r.value)?.[1], h = i.fields.find((l) => l.name === a), d = { ...n, ...o };
    return c("t-kpi", {
      ...h?.type === "money" && { format: `money:${h.currency ?? "USD"}` },
      ...s,
      records: t,
      ...Object.keys(d).length > 0 && { where: JSON.stringify(d) }
    });
  }
  async #u(t) {
    if (await import(new URL(t.module, new URL(".", document.baseURI)).href), !customElements.get(t.element))
      throw new Error(`${t.module} does not define ${t.element}`);
    return Object.assign(c(t.element, {}), { records: this.hub, view: t });
  }
  /** The view that shows a type. A list wins. */
  #m(t) {
    const i = [...this.#i].filter(([, n]) => n.record === t && n.type !== "form");
    return (i.find(([, n]) => n.type === "list") ?? i[0])?.[0] ?? t;
  }
  async #p(t, i) {
    const { view: n, id: r } = t;
    if (!r || !i) {
      this.#a = "", this.#e.hidden = !0, this.#e.replaceChildren();
      return;
    }
    const o = `${i}/${r}`;
    if (o === this.#a) return;
    this.#a = o;
    const s = c("h2", {}), a = c("t-action", { icon: "pencil", href: m({ view: n, id: r, mode: "edit" }) });
    a.append("Edit");
    const h = c("t-action", { icon: "trash-2", variant: "danger" }, "Delete"), d = c("t-record", { records: i, "record-id": r });
    d.linkHref = (u, k) => m({ view: this.#m(u), id: k });
    const l = [a, h];
    for (const u of l) u.hidden = !0;
    d.addEventListener("load", () => {
      s.textContent = d.record?.title ?? "";
      for (const u of l) u.hidden = !1;
    }), d.addEventListener("missing", () => {
      for (const u of l) u.hidden = !0;
    }), h.addEventListener("click", () => {
      d.record && this.#b(i, d.record, h);
    }), this.#e.replaceChildren(c("div", { class: "trebi-bar" }, s, a, h), d), this.#e.hidden = !1;
  }
  async #g(t, i, n) {
    const { id: r, mode: o } = t, s = o && n ? `${n}/${r ?? ""}/${o}` : "";
    if (s === this.#c || (this.#c = s, this.#t.close(), this.#t.replaceChildren(), !s || !n)) return;
    let a;
    try {
      const l = await this.hub.type(n);
      a = o === "new" ? `Add to ${l.label}` : `Edit in ${l.label}`;
    } catch (l) {
      a = b(l);
    }
    if (this.#c !== s) return;
    const h = i?.type === "form" ? i.fields : void 0, d = c("t-record-form", {
      records: n,
      ...o === "edit" && { "record-id": r },
      ...h && { fields: JSON.stringify(h) }
    });
    d.addEventListener("saved", (l) => {
      this.#l(l), this.#d();
    }), d.addEventListener("cancel", () => this.#d()), this.#t.setAttribute("heading", a), this.#t.append(d), this.#t.show();
  }
  #l(t) {
    const { row: i } = t.detail;
    E.show(`Saved ${i.title}`, { tone: "good" });
  }
  /** Leaves the form: a new record goes back to the view, a change to the record. */
  #d() {
    const { view: t, id: i, mode: n, query: r } = this.app.route;
    n && location.replace(m({ view: t, id: i, query: r }));
  }
  #b(t, i, n) {
    const r = c("p", { role: "alert", class: "trebi-error" }), o = c("t-action", { slot: "footer" }, "Cancel"), s = c("t-action", { slot: "footer", variant: "danger" }, "Delete");
    o.addEventListener("click", () => this.#r.close()), s.addEventListener("click", async () => {
      s.setAttribute("disabled", "");
      try {
        await this.hub.client(t).remove(i.id, { ifRevision: i.revision }), this.#r.close(), E.show(`Deleted ${i.title}`);
        const { view: a, query: h } = this.app.route;
        location.replace(m({ view: a, query: h }));
      } catch (a) {
        r.textContent = b(a), s.removeAttribute("disabled");
      }
    }), this.#r.replaceChildren(c("p", {}, `Delete ${i.title}?`), r, o, s), this.#r.show(n);
  }
}
async function J(e, t, i) {
  const n = new j(t, i);
  return e.replaceChildren(c("style", {}, U), n.app), await n.show(), n.app;
}
async function H(e) {
  try {
    const t = e.ownerDocument.getElementById("trebi-app")?.textContent, i = t ? JSON.parse(t) : null;
    if (!i?.views?.length) throw new Error("Trebi did not get the views of this app.");
    const { RecordsHub: n } = await O();
    await J(e, i, n.of(e.ownerDocument));
  } catch (t) {
    e.replaceChildren(L("Nothing to show", b(t)));
  }
}
const C = document.getElementById("trebi-views");
C && H(C);
export {
  p as ViewError,
  J as mountViews,
  H as start,
  x as viewId
};
