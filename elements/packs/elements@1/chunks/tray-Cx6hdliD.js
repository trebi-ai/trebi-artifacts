import { e as r } from "./el-CgTNz9X4.js";
const b = [
  ["pending", "Pending"],
  ["open", "Open"],
  ["resolved", "Resolved"]
], k = {
  pending: "No pending comments",
  open: "No open comments",
  resolved: "No resolved comments"
}, w = (e, n) => e === "addressed" && n ? `Addressed in v${n}` : e;
let $ = null, h = null;
function u(e, n, o, i) {
  const t = r(e, "button", i ?? "button", o);
  t.type = "button", t.dataset.key = n;
  const [l, s] = n.split(":");
  return t.dataset.act = l, s && (t.dataset.id = s), t;
}
function A(e, n, o, i) {
  const t = n.crop;
  if (!t) return null;
  if (t.state !== "ready" || !i)
    return r(
      e,
      "p",
      "cropnote",
      t.state === "queued" ? "Crop in the queue" : `No crop: ${t.reason || "none"}`
    );
  const l = u(e, `crop:${n.id}`, "", "crop");
  l.setAttribute("aria-label", `Crop of comment ${o}, at full size`);
  const s = e.createElement("img");
  return s.src = new URL(i.replace("{comment}", encodeURIComponent(n.id)), location.href).href, s.alt = `Crop of comment ${o}`, s.loading = "lazy", t.w && t.h && (s.style.aspectRatio = `${t.w} / ${t.h}`), l.append(s), l;
}
function x(e, n, o, i) {
  const { root: t, replies: l } = n, s = t.state === "addressed" || t.state === "resolved", d = r(e, "div", "thread");
  d.dataset.key = `thread:${t.id}`, d.dataset.state = t.state;
  const y = r(e, "span", s ? "num done" : "num", s ? "✓" : String(o));
  y.setAttribute("aria-hidden", "true");
  const m = r(e, "div", "head");
  m.append(
    y,
    r(e, "span", "where", n.label),
    r(e, "span", "state", w(t.state, t.addressed))
  );
  const g = A(e, t, o, i);
  d.append(m, r(e, "p", "text", t.text), ...g ? [g] : []);
  for (const f of l) {
    const a = [
      f.author_kind === "agent" ? `agent${t.addressed ? ` · v${t.addressed}` : ""}` : f.author,
      f.state === "pending" ? "pending" : ""
    ].filter((c) => c !== ""), p = r(e, "div", "reply");
    p.append(r(e, "div", "who", a.join(" · ")), r(e, "p", "text", f.text)), d.append(p);
  }
  const v = r(e, "div", "acts");
  return t.state === "pending" ? v.append(u(e, `edit:${t.id}`, "Edit"), u(e, `delete:${t.id}`, "Delete")) : t.state !== "resolved" && v.append(
    u(e, `reply:${t.id}`, "Reply"),
    u(e, `resolve:${t.id}`, "Resolve")
  ), d.append(v), d;
}
function R(e, n) {
  if (!n)
    return $ = null, { node: null, fresh: !1 };
  const o = JSON.stringify([n.edit, n.parent, n.anchor]);
  if ($?.key === o) return { node: $.node, fresh: !1 };
  const i = r(e, "div", "thread composer"), t = r(e, "textarea", "field");
  t.dataset.key = "composer", t.setAttribute("aria-label", "Comment"), t.value = n.text ?? "";
  const l = u(e, "save", "Save"), s = () => {
    l.disabled = t.value.trim() === "";
  };
  t.addEventListener("input", s), s();
  const d = r(e, "div", "acts");
  return d.append(u(e, "cancel", "Cancel"), l), i.append(r(e, "div", "head", n.label), t, d), $ = { key: o, node: i }, { node: i, fresh: !0 };
}
function S(e, n) {
  if (n.pending === 0)
    return h && (h.value = ""), null;
  h ??= r(e, "textarea", "field"), h.dataset.key = "note", h.setAttribute("aria-label", "Note for the batch"), h.placeholder = "Note for the batch (optional)";
  const o = r(e, "footer", "foot");
  return o.append(
    h,
    u(e, "submit", n.pending === 1 ? "Submit 1 comment" : `Submit ${n.pending} comments`)
  ), o;
}
function C(e, n) {
  const o = e.ownerDocument, i = o.activeElement, t = i && e.contains(i) ? i.dataset.key : void 0, l = r(o, "header", "top"), s = r(o, "div", "tabs");
  s.setAttribute("role", "tablist"), s.setAttribute("aria-label", "Review threads");
  for (const [a, p] of b) {
    const c = r(
      o,
      "button",
      a === n.tab ? "button on" : "button",
      n.counts[a] ? `${p} ${n.counts[a]}` : p
    );
    c.type = "button", c.dataset.tab = a, c.dataset.key = `tab:${a}`, c.setAttribute("role", "tab"), c.setAttribute("aria-selected", String(a === n.tab)), s.append(c);
  }
  s.addEventListener("keydown", (a) => {
    const p = [...s.children].indexOf(a.target), c = a.key === "ArrowRight" ? (p + 1) % b.length : a.key === "ArrowLeft" ? (p + b.length - 1) % b.length : a.key === "Home" ? 0 : a.key === "End" ? b.length - 1 : -1;
    c < 0 || p < 0 || (a.preventDefault(), s.children[c].click());
  }), l.append(r(o, "h2", "title", "Review"), s);
  const d = r(o, "div", "threads");
  d.setAttribute("role", "tabpanel"), d.setAttribute("aria-label", `${b.find(([a]) => a === n.tab)?.[1]} comments`);
  const y = n.threads.map((a, p) => ({ t: a, n: p + 1 })).filter(({ t: a }) => a.tab === n.tab);
  d.append(
    ...y.length ? y.map(({ t: a, n: p }) => x(o, a, p, n.crop)) : [r(o, "p", "empty", k[n.tab])]
  );
  const m = R(o, n.composer), g = S(o, n);
  e.replaceChildren(l, d, ...m.node ? [m.node] : [], ...g ? [g] : []);
  const v = n.focus ? e.querySelector(`[data-key="thread:${n.focus}"]`) : null;
  v?.classList.add("focus"), v?.scrollIntoView({ block: "nearest" });
  const f = m.fresh ? "composer" : t?.startsWith("tab:") ? `tab:${n.tab}` : t;
  f && (e.querySelector(`[data-key="${f}"]`) ?? s.children[b.findIndex(([a]) => a === n.tab)])?.focus();
}
export {
  C as render
};
