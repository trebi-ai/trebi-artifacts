function y(n) {
  return new URL(n.url, location.href);
}
async function m(n) {
  const e = (await n.json().catch(() => null))?.error?.message;
  return new Error(
    typeof e == "string" && e !== "" ? e : `the share route answered ${n.status}`
  );
}
async function E(n) {
  const t = await fetch(y(n));
  if (!t.ok) throw await m(t);
  const e = await t.json();
  return { shares: Array.isArray(e.shares) ? e.shares : [] };
}
async function C(n, t) {
  const e = await fetch(y(n), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: t })
  });
  if (!e.ok) throw await m(e);
  return await e.json();
}
async function T(n, t) {
  const e = await fetch(`${y(n).href}/${encodeURIComponent(t)}/revoke`, {
    method: "POST"
  });
  if (!e.ok) throw await m(e);
}
async function L(n, t) {
  const c = n.defaultView?.navigator?.clipboard;
  if (c?.writeText)
    try {
      return await c.writeText(t), !0;
    } catch {
    }
  const s = n.createElement("textarea");
  s.value = t, s.setAttribute("readonly", ""), s.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0", n.body.appendChild(s), s.select();
  let i = !1;
  try {
    i = n.execCommand("copy");
  } catch {
    i = !1;
  }
  return s.remove(), i;
}
function $(n) {
  const t = n.latest ? 0 : n.version;
  return n.shares.find((e) => e.version === t);
}
function x(n) {
  const t = new Date(n.created_at);
  if (Number.isNaN(t.getTime())) return "";
  const e = t.getDate(), c = t.toLocaleString("en", { month: "short" });
  return `${e} ${c}`;
}
function o(n, t, e, c) {
  const s = n.createElement(t);
  return e !== void 0 && (s.className = e), c !== void 0 && (s.textContent = c), s;
}
function O(n, t) {
  const e = n.ownerDocument, c = t.scopes.filter((a) => a.available), s = t.scopes.filter((a) => !a.available), i = c[0], l = [];
  l.push(o(e, "h2", void 0, i?.label ?? "Share")), i?.detail && l.push(o(e, "p", "line", i.detail));
  const b = e.createElement("fieldset"), p = e.createElement("input");
  p.type = "radio", p.name = "share-version", p.value = "latest", p.checked = t.latest;
  const w = e.createElement("label");
  w.append(p, " Latest");
  const d = e.createElement("input");
  d.type = "radio", d.name = "share-version", d.value = "version", d.checked = !t.latest;
  const k = e.createElement("label");
  k.append(d, ` Only v${t.version}`), b.append(w, k), l.push(b);
  const f = $(t), h = o(e, "div", "link");
  if (f) {
    const a = o(e, "a", void 0, f.url);
    a.href = f.url, h.append(a);
    const r = o(e, "button", "btn", "Copy");
    r.type = "button", r.dataset.share = "copy", h.append(r);
  } else {
    const a = o(e, "button", "btn", "Share link");
    a.type = "button", a.dataset.share = "make", h.append(a);
  }
  l.push(h);
  for (const a of s) {
    const r = o(e, "div", "scope off");
    r.append(o(e, "span", void 0, a.label)), a.reason && r.append(o(e, "small", void 0, a.reason)), l.push(r);
  }
  const v = o(e, "div", "foot"), g = [...t.shares].sort((a, r) => a.created_at.localeCompare(r.created_at))[0], S = t.shares.length === 1 ? "1 share" : `${t.shares.length} shares`;
  v.append(o(e, "span", void 0, g ? `${S} · made ${x(g)}` : S));
  for (const a of t.shares) {
    const r = o(e, "div", "share-row");
    r.append(o(e, "span", void 0, `v${a.version === 0 ? "latest" : a.version}`));
    const u = o(e, "button", "btn", "Revoke");
    u.type = "button", u.dataset.share = "revoke", u.dataset.id = a.id, r.append(u), v.append(r);
  }
  l.push(v), n.replaceChildren(...l);
}
export {
  L as copyText,
  $ as currentShare,
  E as listShares,
  x as madeOn,
  C as makeShare,
  O as renderPopover,
  T as revokeShare
};
