import { e as r } from "./el-CgTNz9X4.js";
const b = [
  ["pending", "Pending"],
  ["open", "Open"],
  ["resolved", "Resolved"]
], w = {
  pending: "No pending comments",
  open: "No open comments",
  resolved: "No resolved comments"
}, A = (t, e) => t === "addressed" && e ? `Addressed in v${e}` : t;
let k = null, h = null;
function u(t, e, a, i) {
  const n = r(t, "button", i ?? "button", a);
  n.type = "button", n.dataset.key = e;
  const [l, s] = e.split(":");
  return n.dataset.act = l, s && (n.dataset.id = s), n;
}
function x(t, e, a, i) {
  const n = e.crop;
  if (!n) return null;
  if (n.state !== "ready" || !i)
    return r(
      t,
      "p",
      "cropnote",
      n.state === "queued" ? "Crop in the queue" : `No crop: ${n.reason || "none"}`
    );
  const l = u(t, `crop:${e.id}`, "", "crop");
  l.setAttribute("aria-label", `Crop of comment ${a}, at full size`);
  const s = t.createElement("img");
  return s.src = new URL(i.replace("{comment}", encodeURIComponent(e.id)), location.href).href, s.alt = `Crop of comment ${a}`, s.loading = "lazy", n.w && n.h && (s.style.aspectRatio = `${n.w} / ${n.h}`), l.append(s), l;
}
function R(t, e) {
  const a = r(t, "div", "batch");
  if (a.dataset.key = `batch:${e.id}`, a.append(
    r(t, "span", "where", `Batch ${e.id} · ${e.count} comment${e.count === 1 ? "" : "s"}`)
  ), e.delivery) {
    const i = r(t, "span", "sym", e.delivery.symbol);
    i.setAttribute("aria-hidden", "true");
    const n = r(t, "span", "delivery");
    n.append(i, ` ${e.delivery.text}`), a.append(n);
  }
  return a;
}
function S(t, e, a, i) {
  const { root: n, replies: l } = e, s = n.state === "addressed" || n.state === "resolved", d = r(t, "div", "thread");
  d.dataset.key = `thread:${n.id}`, d.dataset.state = n.state;
  const v = r(t, "span", s ? "num done" : "num", s ? "✓" : String(a));
  v.setAttribute("aria-hidden", "true");
  const g = r(t, "div", "head");
  g.append(
    v,
    r(t, "span", "where", e.label),
    r(t, "span", "state", A(n.state, n.addressed))
  );
  const m = x(t, n, a, i);
  d.append(g, r(t, "p", "text", n.text), ...m ? [m] : []);
  for (const f of l) {
    const $ = [
      f.author_kind === "agent" ? `agent${n.addressed ? ` · v${n.addressed}` : ""}` : f.author,
      f.state === "pending" ? "pending" : ""
    ].filter((p) => p !== ""), o = r(t, "div", "reply");
    o.append(r(t, "div", "who", $.join(" · ")), r(t, "p", "text", f.text)), d.append(o);
  }
  const y = r(t, "div", "acts");
  return n.state === "pending" ? y.append(u(t, `edit:${n.id}`, "Edit"), u(t, `delete:${n.id}`, "Delete")) : n.state !== "resolved" && y.append(
    u(t, `reply:${n.id}`, "Reply"),
    u(t, `resolve:${n.id}`, "Resolve")
  ), d.append(y), d;
}
function N(t, e) {
  if (!e)
    return k = null, { node: null, fresh: !1 };
  const a = JSON.stringify([e.edit, e.parent, e.anchor]);
  if (k?.key === a) return { node: k.node, fresh: !1 };
  const i = r(t, "div", "thread composer"), n = r(t, "textarea", "field");
  n.dataset.key = "composer", n.setAttribute("aria-label", "Comment"), n.value = e.text ?? "";
  const l = u(t, "save", "Save"), s = () => {
    l.disabled = n.value.trim() === "";
  };
  n.addEventListener("input", s), s();
  const d = r(t, "div", "acts");
  return d.append(u(t, "cancel", "Cancel"), l), i.append(r(t, "div", "head", e.label), n, d), k = { key: a, node: i }, { node: i, fresh: !0 };
}
function C(t, e) {
  if (e.pending === 0)
    return h && (h.value = ""), null;
  h ??= r(t, "textarea", "field"), h.dataset.key = "note", h.setAttribute("aria-label", "Note for the batch"), h.placeholder = "Note for the batch (optional)";
  const a = r(t, "footer", "foot");
  return a.append(
    h,
    u(t, "submit", e.pending === 1 ? "Submit 1 comment" : `Submit ${e.pending} comments`)
  ), a;
}
function L(t, e) {
  const a = t.ownerDocument, i = a.activeElement, n = i && t.contains(i) ? i.dataset.key : void 0, l = r(a, "header", "top"), s = r(a, "div", "tabs");
  s.setAttribute("role", "tablist"), s.setAttribute("aria-label", "Review threads");
  for (const [o, p] of b) {
    const c = r(
      a,
      "button",
      o === e.tab ? "button on" : "button",
      e.counts[o] ? `${p} ${e.counts[o]}` : p
    );
    c.type = "button", c.dataset.tab = o, c.dataset.key = `tab:${o}`, c.setAttribute("role", "tab"), c.setAttribute("aria-selected", String(o === e.tab)), s.append(c);
  }
  s.addEventListener("keydown", (o) => {
    const p = [...s.children].indexOf(o.target), c = o.key === "ArrowRight" ? (p + 1) % b.length : o.key === "ArrowLeft" ? (p + b.length - 1) % b.length : o.key === "Home" ? 0 : o.key === "End" ? b.length - 1 : -1;
    c < 0 || p < 0 || (o.preventDefault(), s.children[c].click());
  }), l.append(r(a, "h2", "title", "Review"), s);
  const d = r(a, "div", "threads");
  d.setAttribute("role", "tabpanel"), d.setAttribute("aria-label", `${b.find(([o]) => o === e.tab)?.[1]} comments`);
  const v = e.threads.map((o, p) => ({ t: o, n: p + 1 })).filter(({ t: o }) => o.tab === e.tab), g = e.tab === "open" ? e.batches.map((o) => R(a, o)) : [];
  d.append(
    ...g,
    ...v.length || g.length ? v.map(({ t: o, n: p }) => S(a, o, p, e.crop)) : [r(a, "p", "empty", w[e.tab])]
  );
  const m = N(a, e.composer), y = C(a, e);
  t.replaceChildren(l, d, ...m.node ? [m.node] : [], ...y ? [y] : []);
  const f = e.focus ? t.querySelector(`[data-key="thread:${e.focus}"]`) : null;
  f?.classList.add("focus"), f?.scrollIntoView({ block: "nearest" });
  const $ = m.fresh ? "composer" : n?.startsWith("tab:") ? `tab:${e.tab}` : n;
  $ && (t.querySelector(`[data-key="${$}"]`) ?? s.children[b.findIndex(([o]) => o === e.tab)])?.focus();
}
export {
  L as render
};
