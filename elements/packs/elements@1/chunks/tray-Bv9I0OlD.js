import { e as o } from "./el-CgTNz9X4.js";
const b = [
  ["pending", "Pending"],
  ["open", "Open"],
  ["resolved", "Resolved"]
], S = {
  pending: "No pending comments",
  open: "No open comments",
  resolved: "No resolved comments"
};
let k = null, m = null;
function u(t, e, a, s) {
  const n = o(t, "button", s ?? "button", a);
  n.type = "button", n.dataset.key = e;
  const [i, p] = e.split(":");
  return n.dataset.act = i, p && (n.dataset.id = p), n;
}
function R(t, e, a) {
  return e.tag !== e.root.state && (e.root.addressed ?? 0) > a ? u(t, `goto:${e.root.id}`, e.tag, "state button goto") : o(t, "span", "state", e.tag);
}
function A(t, e, a, s, n) {
  const i = e.crop;
  if (!i) return null;
  const p = n ? ` in v${n}` : "";
  if (i.state !== "ready" || !s)
    return o(
      t,
      "p",
      "cropnote",
      i.state === "queued" ? "Crop in the queue" : n ? `No crop of v${n}` : `No crop: ${i.reason || "none"}`
    );
  const c = u(t, `crop:${e.id}`, "", "crop");
  c.setAttribute("aria-label", `Crop of comment ${a}${p}, at full size`);
  const d = t.createElement("img");
  return d.src = new URL(s.replace("{comment}", encodeURIComponent(e.id)), location.href).href, d.alt = `Crop of comment ${a}${p}`, d.loading = "lazy", i.w && i.h && (d.style.aspectRatio = `${i.w} / ${i.h}`), c.append(d), c;
}
function N(t, e) {
  const a = e.status;
  if (!a.text) return null;
  const s = {
    none: "",
    changed: "▲",
    missing: "⊘",
    checking: "○",
    later: "↗"
  }, n = o(t, "p", `anchor ${a.mark}`), i = o(t, "span", "mark", s[a.mark]);
  return i.setAttribute("aria-hidden", "true"), n.append(i, o(t, "span", "words", a.text)), a.mark === "changed" && n.append(u(t, `origin:${e.root.id}`, `Show v${e.root.version}`)), n;
}
function C(t, e) {
  const a = o(t, "div", "batch");
  if (a.dataset.key = `batch:${e.id}`, a.append(
    o(t, "span", "where", `Batch ${e.id} · ${e.count} comment${e.count === 1 ? "" : "s"}`)
  ), e.delivery) {
    const s = o(t, "span", "sym", e.delivery.symbol);
    s.setAttribute("aria-hidden", "true");
    const n = o(t, "span", "delivery");
    n.append(s, ` ${e.delivery.text}`), a.append(n);
  }
  return a;
}
function E(t, e, a, s) {
  const { root: n } = e, i = o(t, "div", "popover");
  i.setAttribute("role", "dialog"), i.setAttribute("aria-label", `Comment ${a} in v${n.version}`);
  const p = A(t, n, a, s, n.version);
  return p?.classList.contains("cropnote") && i.append(o(t, "p", "cropnote", e.label)), i.append(
    ...p ? [p] : [],
    u(t, `open:${n.id}`, `Open v${n.version}`, "open")
  ), i;
}
function L(t, e, a, s) {
  const { root: n, replies: i } = e, p = n.state === "addressed" || n.state === "resolved", { target: c } = e, d = o(t, "div", "thread");
  d.dataset.key = `thread:${n.id}`, d.dataset.state = n.state;
  const g = o(t, "span", p ? "num done" : "num", p ? "✓" : String(a));
  g.setAttribute("aria-hidden", "true");
  const v = u(t, `show:${n.id}`, e.label, "where");
  v.setAttribute(
    "aria-label",
    "open" in c ? `Open v${c.open} at comment ${a}` : `Show comment ${a} on the page`
  );
  const h = o(t, "div", "head");
  h.append(g, v), e.from && h.append(o(t, "span", "origin", e.from)), h.append(R(t, e, s.view));
  const $ = N(t, e), y = A(t, n, a, s.crop, n.version !== s.view ? n.version : void 0);
  d.append(
    h,
    ...$ ? [$] : [],
    o(t, "p", "text", n.text),
    ...y ? [y] : []
  );
  for (const l of i) {
    const f = [
      l.author_kind === "agent" ? `agent${n.addressed ? ` · v${n.addressed}` : ""}` : l.author,
      l.state === "pending" ? "pending" : ""
    ].filter((x) => x !== ""), w = o(t, "div", "reply");
    w.append(o(t, "div", "who", f.join(" · ")), o(t, "p", "text", l.text)), d.append(w);
  }
  const r = o(t, "div", "acts");
  return n.state === "pending" ? r.append(u(t, `edit:${n.id}`, "Edit"), u(t, `delete:${n.id}`, "Delete")) : n.state !== "resolved" && r.append(
    u(t, `reply:${n.id}`, "Reply"),
    u(t, `resolve:${n.id}`, "Resolve")
  ), d.append(r), s.origin === n.id && d.append(E(t, e, a, s.crop)), d;
}
function O(t, e) {
  if (!e)
    return k = null, { node: null, fresh: !1 };
  const a = JSON.stringify([e.edit, e.parent, e.anchor]);
  if (k?.key === a) return { node: k.node, fresh: !1 };
  const s = o(t, "div", "thread composer"), n = o(t, "textarea", "field");
  n.dataset.key = "composer", n.setAttribute("aria-label", "Comment"), n.value = e.text ?? "";
  const i = u(t, "save", "Save"), p = () => {
    i.disabled = n.value.trim() === "";
  };
  n.addEventListener("input", p), p();
  const c = o(t, "div", "acts");
  return c.append(u(t, "cancel", "Cancel"), i), s.append(o(t, "div", "head", e.label), n, c), k = { key: a, node: s }, { node: s, fresh: !0 };
}
function q(t, e) {
  if (e.pending === 0)
    return m && (m.value = ""), null;
  m ??= o(t, "textarea", "field"), m.dataset.key = "note", m.setAttribute("aria-label", "Note for the batch"), m.placeholder = "Note for the batch (optional)";
  const a = o(t, "footer", "foot");
  return a.append(
    m,
    u(t, "submit", e.pending === 1 ? "Submit 1 comment" : `Submit ${e.pending} comments`)
  ), a;
}
function I(t, e) {
  const a = t.ownerDocument, s = a.activeElement, n = s && t.contains(s) ? s.dataset.key : void 0, i = o(a, "header", "top"), p = o(a, "div", "tabs");
  p.setAttribute("role", "tablist"), p.setAttribute("aria-label", "Review threads");
  for (const [r, l] of b) {
    const f = o(
      a,
      "button",
      r === e.tab ? "button on" : "button",
      e.counts[r] ? `${l} ${e.counts[r]}` : l
    );
    f.type = "button", f.dataset.tab = r, f.dataset.key = `tab:${r}`, f.setAttribute("role", "tab"), f.setAttribute("aria-selected", String(r === e.tab)), p.append(f);
  }
  p.addEventListener("keydown", (r) => {
    const l = [...p.children].indexOf(r.target), f = r.key === "ArrowRight" ? (l + 1) % b.length : r.key === "ArrowLeft" ? (l + b.length - 1) % b.length : r.key === "Home" ? 0 : r.key === "End" ? b.length - 1 : -1;
    f < 0 || l < 0 || (r.preventDefault(), p.children[f].click());
  }), i.append(o(a, "h2", "title", "Review"), p);
  const c = o(a, "div", "threads");
  c.setAttribute("role", "tabpanel"), c.setAttribute("aria-label", `${b.find(([r]) => r === e.tab)?.[1]} comments`);
  const d = e.threads.map((r, l) => ({ t: r, n: l + 1 })).filter(({ t: r }) => r.tab === e.tab), g = e.tab === "open" ? e.batches.map((r) => C(a, r)) : [];
  c.append(
    ...g,
    ...d.length || g.length ? d.map(({ t: r, n: l }) => L(a, r, l, e)) : [o(a, "p", "empty", S[e.tab])]
  );
  const v = O(a, e.composer), h = q(a, e);
  t.replaceChildren(i, c, ...v.node ? [v.node] : [], ...h ? [h] : []);
  const $ = e.focus ? t.querySelector(`[data-key="thread:${e.focus}"]`) : null;
  $?.classList.add("focus"), $?.scrollIntoView({ block: "nearest" });
  const y = v.fresh ? "composer" : n?.startsWith("tab:") ? `tab:${e.tab}` : n;
  y && (t.querySelector(`[data-key="${y}"]`) ?? p.children[b.findIndex(([r]) => r === e.tab)])?.focus();
}
export {
  I as render
};
