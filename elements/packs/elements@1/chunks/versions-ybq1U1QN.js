function m(e) {
  const n = e?.n;
  return typeof n == "number" && Number.isInteger(n) && n > 0;
}
function x(e) {
  let n = e;
  if (typeof e == "string")
    try {
      n = JSON.parse(e);
    } catch {
      return;
    }
  const t = typeof n == "object" && n !== null ? n : {};
  return {
    versions: Array.isArray(t.versions) ? t.versions.filter(m) : [],
    changed: typeof t.changed == "number" && t.changed > 0 ? Math.floor(t.changed) : 0
  };
}
function c(e) {
  return e.versions[0]?.n ?? 0;
}
function d(e) {
  return e.changed > 0 || e.versions.length === 0;
}
function p(e, n, t) {
  return n ? d(e) ? "Latest · in progress" : `Latest · v${c(e)}` : t === c(e) ? `v${t} · latest` : `v${t} · old`;
}
function y(e, n, t) {
  return n || e.changed <= 0 || t !== c(e) ? "" : `${e.changed} ${e.changed === 1 ? "change" : "changes"} since v${t}`;
}
function b(e, n) {
  const t = new Date(e).getTime(), r = (n.getTime() - t) / 1e3;
  return !Number.isFinite(t) || r < 60 ? "now" : r < 3600 ? `${Math.floor(r / 60)} min ago` : r < 86400 ? `${Math.floor(r / 3600)} h ago` : r < 7 * 86400 ? `${Math.floor(r / 86400)} d ago` : new Date(e).toLocaleDateString("en", { day: "numeric", month: "short" });
}
function f(e, n) {
  const t = new URL(e, n.href);
  return t.search = n.search, t.hash = n.hash, t.href;
}
function v(e, n, t) {
  return f(e.replaceAll("{n}", String(n)), t);
}
function w(e, n, t, r, s, a) {
  const u = d(e), i = [];
  if (r && i.push({
    key: "latest",
    text: "Latest",
    detail: u ? "in progress" : `v${c(e)}`,
    current: n,
    progress: u,
    href: f(r, location)
  }), s)
    for (const o of e.versions)
      i.push({
        key: o.n,
        text: o.label ? `v${o.n} · ${o.label}` : `v${o.n}`,
        detail: [o.by, b(o.at, a)].filter((l) => l).join(" · "),
        current: !n && o.n === t,
        progress: !1,
        href: v(s, o.n, location)
      });
  return i;
}
async function $(e, n = fetch) {
  const t = await n(e, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  }), r = await t.json().catch(() => null);
  if (!t.ok) {
    const s = r?.error?.message;
    throw new Error(
      typeof s == "string" && s !== "" ? s : `the snapshot route answered ${t.status}`
    );
  }
  return {
    version: typeof r?.version == "number" ? r.version : 0,
    unchanged: r?.unchanged === !0
  };
}
const h = (e, n) => w(n, e.follow, e.n, e.latestURL, e.versionURL, /* @__PURE__ */ new Date());
function A(e, n, t) {
  const r = d(t);
  e.btn.classList.toggle("progress", n.follow && r), e.text.textContent = p(t, n.follow, n.n), e.btn.hidden = !n.latestURL && (!n.versionURL || t.versions.length === 0), e.go.hidden = n.follow || n.n === c(t) || !n.latestURL;
  const s = y(t, n.follow, n.n);
  e.sinceText.textContent = s, e.since.hidden = s === "", e.sinceShow.hidden = n.latestURL === "", e.menu.hidden || g(e, h(n, t));
}
function L(e, n, t) {
  e.menu.hidden = !1, g(e, h(n, t)), e.btn.setAttribute("aria-expanded", "true");
}
function k(e) {
  e.menu.hidden || (e.menu.hidden = !0, e.menu.replaceChildren(), e.btn.setAttribute("aria-expanded", "false"));
}
function g(e, n) {
  const t = e.menu.querySelector(".row:focus")?.dataset.key;
  e.menu.replaceChildren(
    ...n.map((s) => {
      const a = document.createElement("a");
      a.className = s.progress ? "row progress" : "row", a.setAttribute("role", "menuitem"), a.href = s.href, a.dataset.key = String(s.key), s.current && a.setAttribute("aria-current", "page");
      const u = document.createElement("span");
      u.className = "ring", u.setAttribute("aria-hidden", "true");
      const i = document.createElement("span");
      i.className = "text";
      const o = document.createElement("span");
      o.className = "label", o.textContent = s.text;
      const l = document.createElement("small");
      return l.textContent = s.detail, i.append(o, l), a.append(u, i), a;
    })
  );
  const r = [...e.menu.querySelectorAll(".row")];
  (r.find((s) => s.dataset.key === t) ?? r.find((s) => s.getAttribute("aria-current") !== null) ?? r[0])?.focus();
}
export {
  k as closeMenu,
  d as inProgress,
  c as newest,
  L as openMenu,
  w as pickerRows,
  p as pickerText,
  $ as postSnapshot,
  x as readTimeline,
  A as renderHeader,
  y as sinceText,
  v as versionHref,
  f as withQuery
};
