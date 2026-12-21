import { a as m } from "./ago-CF_2jbYY.js";
import { f as p } from "./error-43e9aU-q.js";
function b(e) {
  const n = e?.n;
  return typeof n == "number" && Number.isInteger(n) && n > 0;
}
function k(e) {
  let n = e;
  if (typeof e == "string")
    try {
      n = JSON.parse(e);
    } catch {
      return;
    }
  const t = typeof n == "object" && n !== null ? n : {};
  return {
    versions: Array.isArray(t.versions) ? t.versions.filter(b) : [],
    changed: typeof t.changed == "number" && t.changed > 0 ? Math.floor(t.changed) : 0
  };
}
function u(e) {
  return e.versions[0]?.n ?? 0;
}
function d(e) {
  return e.changed > 0 || e.versions.length === 0;
}
function y(e, n, t) {
  return n ? d(e) ? "Latest · in progress" : `Latest · v${u(e)}` : t === u(e) ? `v${t} · latest` : `v${t} · old`;
}
function v(e, n, t) {
  return n || e.changed <= 0 || t !== u(e) ? "" : `${e.changed} ${e.changed === 1 ? "change" : "changes"} since v${t}`;
}
function f(e, n) {
  const t = new URL(e, n.href);
  return t.search = n.search, t.hash = n.hash, t.href;
}
function w(e, n, t) {
  return f(e.replaceAll("{n}", String(n)), t);
}
function x(e, n, t, o, r, a) {
  const c = d(e), i = [];
  if (o && i.push({
    key: "latest",
    text: "Latest",
    detail: c ? "in progress" : `v${u(e)}`,
    current: n,
    progress: c,
    href: f(o, location)
  }), r)
    for (const s of e.versions)
      i.push({
        key: s.n,
        text: s.label ? `v${s.n} · ${s.label}` : `v${s.n}`,
        detail: [s.by, m(s.at, a)].filter((l) => l).join(" · "),
        current: !n && s.n === t,
        progress: !1,
        href: w(r, s.n, location)
      });
  return i;
}
async function L(e, n = fetch) {
  const t = await n(e, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  if (!t.ok) throw await p(t, "snapshot route");
  const o = await t.json().catch(() => null);
  return {
    version: typeof o?.version == "number" ? o.version : 0,
    unchanged: o?.unchanged === !0
  };
}
const h = (e, n) => x(n, e.follow, e.n, e.latestURL, e.versionURL, /* @__PURE__ */ new Date());
function S(e, n, t) {
  const o = d(t);
  e.btn.classList.toggle("progress", n.follow && o), e.text.textContent = y(t, n.follow, n.n), e.btn.hidden = !n.latestURL && (!n.versionURL || t.versions.length === 0), e.go.hidden = n.follow || n.n === u(t) || !n.latestURL;
  const r = v(t, n.follow, n.n);
  e.sinceText.textContent = r, e.since.hidden = r === "", e.sinceShow.hidden = n.latestURL === "", e.menu.hidden || g(e, h(n, t));
}
function C(e, n, t) {
  e.menu.hidden = !1, g(e, h(n, t)), e.btn.setAttribute("aria-expanded", "true");
}
function N(e) {
  e.menu.hidden || (e.menu.hidden = !0, e.menu.replaceChildren(), e.btn.setAttribute("aria-expanded", "false"));
}
function g(e, n) {
  const t = e.menu.querySelector(".row:focus")?.dataset.key;
  e.menu.replaceChildren(
    ...n.map((r) => {
      const a = document.createElement("a");
      a.className = r.progress ? "row progress" : "row", a.setAttribute("role", "menuitem"), a.href = r.href, a.dataset.key = String(r.key), r.current && a.setAttribute("aria-current", "page");
      const c = document.createElement("span");
      c.className = "ring", c.setAttribute("aria-hidden", "true");
      const i = document.createElement("span");
      i.className = "text";
      const s = document.createElement("span");
      s.className = "label", s.textContent = r.text;
      const l = document.createElement("small");
      return l.textContent = r.detail, i.append(s, l), a.append(c, i), a;
    })
  );
  const o = [...e.menu.querySelectorAll(".row")];
  (o.find((r) => r.dataset.key === t) ?? o.find((r) => r.getAttribute("aria-current") !== null) ?? o[0])?.focus();
}
export {
  N as closeMenu,
  d as inProgress,
  u as newest,
  C as openMenu,
  x as pickerRows,
  y as pickerText,
  L as postSnapshot,
  k as readTimeline,
  S as renderHeader,
  v as sinceText,
  w as versionHref,
  f as withQuery
};
