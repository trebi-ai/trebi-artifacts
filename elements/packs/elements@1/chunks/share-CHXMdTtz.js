function y(t) {
  return new URL(t.url, location.href);
}
async function m(t) {
  const e = (await t.json().catch(() => null))?.error?.message;
  return new Error(
    typeof e == "string" && e !== "" ? e : `the share route answered ${t.status}`
  );
}
function $(t) {
  return { ...t, version: typeof t.version == "number" ? t.version : 0 };
}
async function A(t) {
  const n = await fetch(y(t));
  if (!n.ok) throw await m(n);
  const e = await n.json();
  return { shares: (Array.isArray(e.shares) ? e.shares : []).filter((o) => !o.revokedAt).map($) };
}
async function C(t, n) {
  const e = await fetch(y(t), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: n })
  });
  if (!e.ok) throw await m(e);
  return $(await e.json());
}
async function T(t, n) {
  const e = await fetch(`${y(t).href}/${encodeURIComponent(n)}/revoke`, {
    method: "POST"
  });
  if (!e.ok) throw await m(e);
}
async function L(t, n) {
  const i = t.defaultView?.navigator?.clipboard;
  if (i?.writeText)
    try {
      return await i.writeText(n), !0;
    } catch {
    }
  const o = t.createElement("textarea");
  o.value = n, o.setAttribute("readonly", ""), o.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0", t.body.appendChild(o), o.select();
  let c = !1;
  try {
    c = t.execCommand("copy");
  } catch {
    c = !1;
  }
  return o.remove(), c;
}
function x(t) {
  const n = t.latest ? 0 : t.version;
  return t.shares.find((e) => e.version === n);
}
function E(t) {
  const n = new Date(t.createdAt);
  if (Number.isNaN(n.getTime())) return "";
  const e = n.getDate(), i = n.toLocaleString("en", { month: "short" });
  return `${e} ${i}`;
}
function r(t, n, e, i) {
  const o = t.createElement(n);
  return e !== void 0 && (o.className = e), i !== void 0 && (o.textContent = i), o;
}
function O(t, n) {
  const e = t.ownerDocument, i = n.scopes.filter((a) => a.available), o = n.scopes.filter((a) => !a.available), c = i[0], l = [];
  l.push(r(e, "h2", void 0, c?.label ?? "Share")), c?.detail && l.push(r(e, "p", "line", c.detail));
  const b = e.createElement("fieldset"), p = e.createElement("input");
  p.type = "radio", p.name = "share-version", p.value = "latest", p.checked = n.latest;
  const w = e.createElement("label");
  w.append(p, " Latest");
  const d = e.createElement("input");
  d.type = "radio", d.name = "share-version", d.value = "version", d.checked = !n.latest;
  const k = e.createElement("label");
  k.append(d, ` Only v${n.version}`), b.append(w, k), l.push(b);
  const f = x(n), h = r(e, "div", "link");
  if (f) {
    const a = r(e, "a", void 0, f.url);
    a.href = f.url, h.append(a);
    const s = r(e, "button", "btn", "Copy");
    s.type = "button", s.dataset.share = "copy", h.append(s);
  } else {
    const a = r(e, "button", "btn", "Share link");
    a.type = "button", a.dataset.share = "make", h.append(a);
  }
  l.push(h);
  for (const a of o) {
    const s = r(e, "div", "scope off");
    s.append(r(e, "span", void 0, a.label)), a.reason && s.append(r(e, "small", void 0, a.reason)), l.push(s);
  }
  const v = r(e, "div", "foot"), g = [...n.shares].sort(
    (a, s) => (a.createdAt ?? "").localeCompare(s.createdAt ?? "")
  )[0], S = n.shares.length === 1 ? "1 share" : `${n.shares.length} shares`;
  v.append(r(e, "span", void 0, g ? `${S} · made ${E(g)}` : S));
  for (const a of n.shares) {
    const s = r(e, "div", "share-row");
    s.append(r(e, "span", void 0, `v${a.version === 0 ? "latest" : a.version}`));
    const u = r(e, "button", "btn", "Revoke");
    u.type = "button", u.dataset.share = "revoke", u.dataset.id = a.id, s.append(u), v.append(s);
  }
  l.push(v), t.replaceChildren(...l);
}
export {
  L as copyText,
  x as currentShare,
  A as listShares,
  E as madeOn,
  C as makeShare,
  O as renderPopover,
  T as revokeShare
};
