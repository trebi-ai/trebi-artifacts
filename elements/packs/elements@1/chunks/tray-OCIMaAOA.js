import { e as o } from "./el-CgTNz9X4.js";
const f = [
  ["pending", "Pending"],
  ["open", "Open"],
  ["resolved", "Resolved"]
], $ = {
  pending: "No pending comments",
  open: "No open comments",
  resolved: "No resolved comments"
}, x = (e, t) => e === "addressed" && t ? `Addressed in v${t}` : e;
let k = null, h = null;
function m(e, t, r, a) {
  const d = o(e, "button", "button", r);
  d.type = "button", d.dataset.key = t;
  const [i, s] = t.split(":");
  return d.dataset.act = i, s && (d.dataset.id = s), d;
}
function A(e, t, r) {
  const { root: a, replies: d } = t, i = a.state === "addressed" || a.state === "resolved", s = o(e, "div", "thread");
  s.dataset.key = `thread:${a.id}`, s.dataset.state = a.state;
  const l = o(e, "span", i ? "num done" : "num", i ? "✓" : String(r));
  l.setAttribute("aria-hidden", "true");
  const v = o(e, "div", "head");
  v.append(
    l,
    o(e, "span", "where", t.label),
    o(e, "span", "state", x(a.state, a.addressed))
  ), s.append(v, o(e, "p", "text", a.text));
  for (const b of d) {
    const g = [
      b.author_kind === "agent" ? `agent${a.addressed ? ` · v${a.addressed}` : ""}` : b.author,
      b.state === "pending" ? "pending" : ""
    ].filter((n) => n !== ""), y = o(e, "div", "reply");
    y.append(o(e, "div", "who", g.join(" · ")), o(e, "p", "text", b.text)), s.append(y);
  }
  const u = o(e, "div", "acts");
  return a.state === "pending" ? u.append(m(e, `edit:${a.id}`, "Edit"), m(e, `delete:${a.id}`, "Delete")) : a.state !== "resolved" && u.append(
    m(e, `reply:${a.id}`, "Reply"),
    m(e, `resolve:${a.id}`, "Resolve")
  ), s.append(u), s;
}
function w(e, t) {
  if (!t)
    return k = null, { node: null, fresh: !1 };
  const r = JSON.stringify([t.edit, t.parent, t.anchor]);
  if (k?.key === r) return { node: k.node, fresh: !1 };
  const a = o(e, "div", "thread composer"), d = o(e, "textarea", "field");
  d.dataset.key = "composer", d.setAttribute("aria-label", "Comment"), d.value = t.text ?? "";
  const i = m(e, "save", "Save"), s = () => {
    i.disabled = d.value.trim() === "";
  };
  d.addEventListener("input", s), s();
  const l = o(e, "div", "acts");
  return l.append(m(e, "cancel", "Cancel"), i), a.append(o(e, "div", "head", t.label), d, l), k = { key: r, node: a }, { node: a, fresh: !0 };
}
function S(e, t) {
  if (t.pending === 0)
    return h && (h.value = ""), null;
  h ??= o(e, "textarea", "field"), h.dataset.key = "note", h.setAttribute("aria-label", "Note for the batch"), h.placeholder = "Note for the batch (optional)";
  const r = o(e, "footer", "foot");
  return r.append(
    h,
    m(e, "submit", t.pending === 1 ? "Submit 1 comment" : `Submit ${t.pending} comments`)
  ), r;
}
function E(e, t) {
  const r = e.ownerDocument, a = r.activeElement, d = a && e.contains(a) ? a.dataset.key : void 0, i = o(r, "header", "top"), s = o(r, "div", "tabs");
  s.setAttribute("role", "tablist"), s.setAttribute("aria-label", "Review threads");
  for (const [n, p] of f) {
    const c = o(
      r,
      "button",
      n === t.tab ? "button on" : "button",
      t.counts[n] ? `${p} ${t.counts[n]}` : p
    );
    c.type = "button", c.dataset.tab = n, c.dataset.key = `tab:${n}`, c.setAttribute("role", "tab"), c.setAttribute("aria-selected", String(n === t.tab)), s.append(c);
  }
  s.addEventListener("keydown", (n) => {
    const p = [...s.children].indexOf(n.target), c = n.key === "ArrowRight" ? (p + 1) % f.length : n.key === "ArrowLeft" ? (p + f.length - 1) % f.length : n.key === "Home" ? 0 : n.key === "End" ? f.length - 1 : -1;
    c < 0 || p < 0 || (n.preventDefault(), s.children[c].click());
  }), i.append(o(r, "h2", "title", "Review"), s);
  const l = o(r, "div", "threads");
  l.setAttribute("role", "tabpanel"), l.setAttribute("aria-label", `${f.find(([n]) => n === t.tab)?.[1]} comments`);
  const v = t.threads.map((n, p) => ({ t: n, n: p + 1 })).filter(({ t: n }) => n.tab === t.tab);
  l.append(
    ...v.length ? v.map(({ t: n, n: p }) => A(r, n, p)) : [o(r, "p", "empty", $[t.tab])]
  );
  const u = w(r, t.composer), b = S(r, t);
  e.replaceChildren(i, l, ...u.node ? [u.node] : [], ...b ? [b] : []);
  const g = t.focus ? e.querySelector(`[data-key="thread:${t.focus}"]`) : null;
  g?.classList.add("focus"), g?.scrollIntoView({ block: "nearest" });
  const y = u.fresh ? "composer" : d?.startsWith("tab:") ? `tab:${t.tab}` : d;
  y && (e.querySelector(`[data-key="${y}"]`) ?? s.children[f.findIndex(([n]) => n === t.tab)])?.focus();
}
export {
  E as render
};
