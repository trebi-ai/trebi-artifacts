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
  return { shares: (Array.isArray(e.shares) ? e.shares : []).filter((o) => !o.revokedAt) };
}
async function A(n, t) {
  const e = await fetch(y(n), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: t })
  });
  if (!e.ok) throw await m(e);
  return await e.json();
}
async function C(n, t) {
  const e = await fetch(`${y(n).href}/${encodeURIComponent(t)}/revoke`, {
    method: "POST"
  });
  if (!e.ok) throw await m(e);
}
async function T(n, t) {
  const c = n.defaultView?.navigator?.clipboard;
  if (c?.writeText)
    try {
      return await c.writeText(t), !0;
    } catch {
    }
  const o = n.createElement("textarea");
  o.value = t, o.setAttribute("readonly", ""), o.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0", n.body.appendChild(o), o.select();
  let i = !1;
  try {
    i = n.execCommand("copy");
  } catch {
    i = !1;
  }
  return o.remove(), i;
}
function $(n) {
  const t = n.latest ? 0 : n.version;
  return n.shares.find((e) => e.version === t);
}
function x(n) {
  const t = new Date(n.createdAt);
  if (Number.isNaN(t.getTime())) return "";
  const e = t.getDate(), c = t.toLocaleString("en", { month: "short" });
  return `${e} ${c}`;
}
function s(n, t, e, c) {
  const o = n.createElement(t);
  return e !== void 0 && (o.className = e), c !== void 0 && (o.textContent = c), o;
}
function L(n, t) {
  const e = n.ownerDocument, c = t.scopes.filter((a) => a.available), o = t.scopes.filter((a) => !a.available), i = c[0], l = [];
  l.push(s(e, "h2", void 0, i?.label ?? "Share")), i?.detail && l.push(s(e, "p", "line", i.detail));
  const b = e.createElement("fieldset"), p = e.createElement("input");
  p.type = "radio", p.name = "share-version", p.value = "latest", p.checked = t.latest;
  const w = e.createElement("label");
  w.append(p, " Latest");
  const d = e.createElement("input");
  d.type = "radio", d.name = "share-version", d.value = "version", d.checked = !t.latest;
  const k = e.createElement("label");
  k.append(d, ` Only v${t.version}`), b.append(w, k), l.push(b);
  const f = $(t), h = s(e, "div", "link");
  if (f) {
    const a = s(e, "a", void 0, f.url);
    a.href = f.url, h.append(a);
    const r = s(e, "button", "btn", "Copy");
    r.type = "button", r.dataset.share = "copy", h.append(r);
  } else {
    const a = s(e, "button", "btn", "Share link");
    a.type = "button", a.dataset.share = "make", h.append(a);
  }
  l.push(h);
  for (const a of o) {
    const r = s(e, "div", "scope off");
    r.append(s(e, "span", void 0, a.label)), a.reason && r.append(s(e, "small", void 0, a.reason)), l.push(r);
  }
  const v = s(e, "div", "foot"), g = [...t.shares].sort(
    (a, r) => (a.createdAt ?? "").localeCompare(r.createdAt ?? "")
  )[0], S = t.shares.length === 1 ? "1 share" : `${t.shares.length} shares`;
  v.append(s(e, "span", void 0, g ? `${S} · made ${x(g)}` : S));
  for (const a of t.shares) {
    const r = s(e, "div", "share-row");
    r.append(s(e, "span", void 0, `v${a.version === 0 ? "latest" : a.version}`));
    const u = s(e, "button", "btn", "Revoke");
    u.type = "button", u.dataset.share = "revoke", u.dataset.id = a.id, r.append(u), v.append(r);
  }
  l.push(v), n.replaceChildren(...l);
}
export {
  T as copyText,
  $ as currentShare,
  E as listShares,
  x as madeOn,
  A as makeShare,
  L as renderPopover,
  C as revokeShare
};
