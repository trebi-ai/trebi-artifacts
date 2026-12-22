import { e as o } from "./el-CgTNz9X4.js";
const m = [
  ["pending", "Pending"],
  ["open", "Open"],
  ["resolved", "Resolved"]
], R = {
  pending: "No pending comments",
  open: "No open comments",
  resolved: "No resolved comments"
};
let S = null, v = null;
function c(t, e, a, i) {
  const n = o(t, "button", i ?? "button", a);
  n.type = "button", n.dataset.key = e;
  const [r, d] = e.split(":");
  return n.dataset.act = r, d && (n.dataset.id = d), n;
}
function N(t, e, a) {
  return e.tag !== e.root.state && (e.root.addressed ?? 0) > a ? c(t, `goto:${e.root.id}`, e.tag, "state button goto") : o(t, "span", "state", e.tag);
}
function E(t, e, a, i, n) {
  const r = e.crop;
  if (!r) return null;
  const d = n ? ` in v${n}` : "";
  if (r.state !== "ready" || !i)
    return o(
      t,
      "p",
      "cropnote",
      r.state === "queued" ? "Crop in the queue" : n ? `No crop of v${n}` : `No crop: ${r.reason || "none"}`
    );
  const p = c(t, `crop:${e.id}`, "", "crop");
  p.setAttribute("aria-label", `Crop of comment ${a}${d}, at full size`);
  const l = t.createElement("img");
  return l.src = new URL(i.replace("{comment}", encodeURIComponent(e.id)), location.href).href, l.alt = `Crop of comment ${a}${d}`, l.loading = "lazy", r.w && r.h && (l.style.aspectRatio = `${r.w} / ${r.h}`), p.append(l), p;
}
function L(t, e) {
  const a = e.status;
  if (!a.text) return null;
  const i = {
    none: "",
    changed: "▲",
    missing: "⊘",
    checking: "○",
    later: "↗"
  }, n = o(t, "p", `anchor ${a.mark}`), r = o(t, "span", "mark", i[a.mark]);
  return r.setAttribute("aria-hidden", "true"), n.append(r, o(t, "span", "words", a.text)), a.mark === "changed" && n.append(c(t, `origin:${e.root.id}`, `Show v${e.root.version}`)), n;
}
function q(t, e) {
  const a = o(t, "div", "batch");
  if (a.dataset.key = `batch:${e.id}`, a.append(
    o(t, "span", "where", `Batch ${e.id} · ${e.count} comment${e.count === 1 ? "" : "s"}`)
  ), e.delivery) {
    const i = o(t, "span", "sym", e.delivery.symbol);
    i.setAttribute("aria-hidden", "true");
    const n = o(t, "span", "delivery");
    n.append(i, ` ${e.delivery.text}`), a.append(n);
  }
  return a;
}
function O(t, e, a, i) {
  const { root: n } = e, r = o(t, "div", "popover");
  r.setAttribute("role", "dialog"), r.setAttribute("aria-label", `Comment ${a} in v${n.version}`);
  const d = E(t, n, a, i, n.version);
  return d?.classList.contains("cropnote") && r.append(o(t, "p", "cropnote", e.label)), r.append(
    ...d ? [d] : [],
    c(t, `open:${n.id}`, `Open v${n.version}`, "open")
  ), r;
}
function T(t, e, a, i) {
  const { root: n, replies: r } = e, d = n.state === "addressed" || n.state === "resolved", { target: p } = e, l = o(t, "div", "thread");
  l.dataset.key = `thread:${n.id}`, l.dataset.state = n.state;
  const k = o(t, "span", d ? "num done" : "num", d ? "✓" : String(a));
  k.setAttribute("aria-hidden", "true");
  const f = c(t, `show:${n.id}`, e.label, "where");
  f.setAttribute(
    "aria-label",
    "open" in p ? `Open v${p.open} at comment ${a}` : `Show comment ${a} on the page`
  );
  const b = o(t, "div", "head");
  b.append(k, f), e.from && b.append(o(t, "span", "origin", e.from)), b.append(N(t, e, i.view));
  const g = L(t, e), w = E(t, n, a, i.crop, n.version !== i.view ? n.version : void 0);
  l.append(
    b,
    ...g ? [g] : [],
    o(t, "p", "text", n.text),
    ...w ? [w] : []
  );
  for (const $ of r) {
    const C = [
      $.author_kind === "agent" ? `agent${n.addressed ? ` · v${n.addressed}` : ""}` : $.author,
      $.state === "pending" ? "pending" : ""
    ].filter((x) => x !== ""), A = o(t, "div", $.author_kind === "agent" ? "reply agent" : "reply");
    A.append(o(t, "div", "who", C.join(" · ")), o(t, "p", "text", $.text)), l.append(A);
  }
  const y = o(t, "div", "acts");
  return n.state === "pending" ? y.append(c(t, `edit:${n.id}`, "Edit"), c(t, `delete:${n.id}`, "Delete")) : n.state !== "resolved" && y.append(
    c(t, `reply:${n.id}`, "Reply"),
    c(t, `resolve:${n.id}`, "Resolve")
  ), l.append(y), i.origin === n.id && l.append(O(t, e, a, i.crop)), l;
}
function D(t, e) {
  if (!e)
    return S = null, { node: null, fresh: !1 };
  const a = JSON.stringify([e.edit, e.parent, e.anchor]);
  if (S?.key === a) return { node: S.node, fresh: !1 };
  const i = o(t, "div", "thread composer"), n = o(t, "textarea", "field");
  n.dataset.key = "composer", n.setAttribute("aria-label", e.parent ? e.label : "Comment"), n.value = e.text ?? "";
  const r = c(t, "save", "Save");
  r.title = "Save (Ctrl+Enter)";
  const d = () => {
    r.disabled = n.value.trim() === "";
  };
  n.addEventListener("input", d), n.addEventListener("keydown", (l) => {
    l.key !== "Enter" || !(l.ctrlKey || l.metaKey) || l.isComposing || (l.preventDefault(), r.click());
  }), d();
  const p = o(t, "div", "acts");
  return p.append(c(t, "cancel", "Cancel"), r), i.append(o(t, "div", "head", e.label), n, p), S = { key: a, node: i }, { node: i, fresh: !0 };
}
function I(t, e) {
  if (e.pending === 0)
    return v && (v.value = ""), null;
  v ??= o(t, "textarea", "field"), v.dataset.key = "note", v.setAttribute("aria-label", "Note for the batch"), v.placeholder = "Note for the batch (optional)";
  const a = o(t, "footer", "foot");
  return a.append(
    v,
    c(t, "submit", e.pending === 1 ? "Submit 1 comment" : `Submit ${e.pending} comments`)
  ), a;
}
function z(t, e) {
  const a = t.ownerDocument, i = a.activeElement, n = i && t.contains(i) ? i.dataset.key : void 0, r = o(a, "header", "top"), d = o(a, "div", "tabs");
  d.setAttribute("role", "tablist"), d.setAttribute("aria-label", "Review threads");
  for (const [s, u] of m) {
    const h = o(
      a,
      "button",
      s === e.tab ? "button on" : "button",
      e.counts[s] ? `${u} ${e.counts[s]}` : u
    );
    h.type = "button", h.dataset.tab = s, h.dataset.key = `tab:${s}`, h.setAttribute("role", "tab"), h.setAttribute("aria-selected", String(s === e.tab)), d.append(h);
  }
  d.addEventListener("keydown", (s) => {
    const u = [...d.children].indexOf(s.target), h = s.key === "ArrowRight" ? (u + 1) % m.length : s.key === "ArrowLeft" ? (u + m.length - 1) % m.length : s.key === "Home" ? 0 : s.key === "End" ? m.length - 1 : -1;
    h < 0 || u < 0 || (s.preventDefault(), d.children[h].click());
  }), r.append(o(a, "h2", "title", "Review"), d);
  const p = o(a, "div", "threads");
  p.setAttribute("role", "tabpanel"), p.setAttribute("aria-label", `${m.find(([s]) => s === e.tab)?.[1]} comments`);
  const l = e.threads.map((s, u) => ({ t: s, n: u + 1 })).filter(({ t: s }) => s.tab === e.tab), k = e.tab === "open" ? e.batches.map((s) => q(a, s)) : [];
  p.append(
    ...k,
    ...l.length || k.length ? l.map(({ t: s, n: u }) => T(a, s, u, e)) : [o(a, "p", "empty", R[e.tab])]
  );
  const f = D(a, e.composer), b = e.composer?.parent ?? e.composer?.edit, g = b && p.querySelector(`[data-key="thread:${b}"] > .acts`);
  f.node && g && g.replaceWith(f.node);
  const w = I(a, e), y = t.querySelector(".threads"), C = y?.getAttribute("aria-label") === p.getAttribute("aria-label") ? y?.scrollTop ?? 0 : 0;
  t.replaceChildren(r, p, ...f.node && !g ? [f.node] : [], ...w ? [w] : []), p.scrollTop = C;
  const A = e.focus ? t.querySelector(`[data-key="thread:${e.focus}"]`) : null;
  A?.classList.add("focus"), A?.scrollIntoView({ block: "nearest" });
  const x = f.fresh ? "composer" : n?.startsWith("tab:") ? `tab:${e.tab}` : n;
  x && (t.querySelector(`[data-key="${x}"]`) ?? d.children[m.findIndex(([s]) => s === e.tab)])?.focus();
}
export {
  z as render
};
