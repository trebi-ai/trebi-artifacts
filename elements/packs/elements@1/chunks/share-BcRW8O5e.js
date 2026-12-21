import { e as o } from "./el-CgTNz9X4.js";
import { f as m } from "./error-43e9aU-q.js";
function y(a) {
  return new URL(a.url, location.href);
}
function $(a) {
  return { ...a, version: typeof a.version == "number" ? a.version : 0 };
}
async function E(a) {
  const t = await fetch(y(a));
  if (!t.ok) throw await m(t, "share route");
  const e = await t.json();
  return { shares: (Array.isArray(e.shares) ? e.shares : []).filter((s) => !s.revokedAt).map($) };
}
async function L(a, t) {
  const e = await fetch(y(a), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: t })
  });
  if (!e.ok) throw await m(e, "share route");
  return $(await e.json());
}
async function O(a, t) {
  const e = await fetch(`${y(a).href}/${encodeURIComponent(t)}/revoke`, {
    method: "POST"
  });
  if (!e.ok) throw await m(e, "share route");
}
async function N(a, t) {
  const i = a.defaultView?.navigator?.clipboard;
  if (i?.writeText)
    try {
      return await i.writeText(t), !0;
    } catch {
    }
  const s = a.createElement("textarea");
  s.value = t, s.setAttribute("readonly", ""), s.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0", a.body.appendChild(s), s.select();
  let c = !1;
  try {
    c = a.execCommand("copy");
  } catch {
    c = !1;
  }
  return s.remove(), c;
}
function g(a) {
  const t = a.latest ? 0 : a.version;
  return a.shares.find((e) => e.version === t);
}
function A(a) {
  const t = new Date(a.createdAt);
  if (Number.isNaN(t.getTime())) return "";
  const e = t.getDate(), i = t.toLocaleString("en", { month: "short" });
  return `${e} ${i}`;
}
function j(a, t) {
  const e = a.ownerDocument, i = t.scopes.filter((n) => n.available), s = t.scopes.filter((n) => !n.available), c = i[0], l = [];
  l.push(o(e, "h2", void 0, c?.label ?? "Share")), c?.detail && l.push(o(e, "p", "line", c.detail));
  const b = e.createElement("fieldset"), p = e.createElement("input");
  p.type = "radio", p.name = "share-version", p.value = "latest", p.checked = t.latest;
  const w = e.createElement("label");
  w.append(p, " Latest");
  const d = e.createElement("input");
  d.type = "radio", d.name = "share-version", d.value = "version", d.checked = !t.latest;
  const k = e.createElement("label");
  k.append(d, ` Only v${t.version}`), b.append(w, k), l.push(b);
  const f = g(t), h = o(e, "div", "link");
  if (f) {
    const n = o(e, "a", void 0, f.url);
    n.href = f.url, h.append(n);
    const r = o(e, "button", "btn", "Copy");
    r.type = "button", r.dataset.share = "copy", h.append(r);
  } else {
    const n = o(e, "button", "btn", "Share link");
    n.type = "button", n.dataset.share = "make", h.append(n);
  }
  l.push(h);
  for (const n of s) {
    const r = o(e, "div", "scope off");
    r.append(o(e, "span", void 0, n.label)), n.reason && r.append(o(e, "small", void 0, n.reason)), l.push(r);
  }
  const v = o(e, "div", "foot"), S = [...t.shares].sort(
    (n, r) => (n.createdAt ?? "").localeCompare(r.createdAt ?? "")
  )[0], x = t.shares.length === 1 ? "1 share" : `${t.shares.length} shares`;
  v.append(o(e, "span", void 0, S ? `${x} · made ${A(S)}` : x));
  for (const n of t.shares) {
    const r = o(e, "div", "share-row");
    r.append(o(e, "span", void 0, `v${n.version === 0 ? "latest" : n.version}`));
    const u = o(e, "button", "btn", "Revoke");
    u.type = "button", u.dataset.share = "revoke", u.dataset.id = n.id, r.append(u), v.append(r);
  }
  l.push(v), a.replaceChildren(...l);
}
export {
  N as copyText,
  g as currentShare,
  E as listShares,
  A as madeOn,
  L as makeShare,
  j as renderPopover,
  O as revokeShare
};
