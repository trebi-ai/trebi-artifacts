import { p as N } from "./sync-ByrrFURV.js";
const k = /\.css$/i, $ = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i, H = /\.html?$/i, I = /fixed|sticky/, F = /\/(live|board)\.js(\?|$)/i, W = {
  IMG: "Image",
  P: "Paragraph",
  UL: "List",
  OL: "List",
  TABLE: "Table",
  BLOCKQUOTE: "Quote",
  PRE: "Code",
  DL: "List"
};
function S(n, e) {
  let t = "";
  for (const s of n.querySelectorAll("h1,h2,h3,h4"))
    (s.contains(e) || (s.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) && (t = (s.textContent ?? "").replace(/\s+/g, " ").trim());
  return t !== "" ? t.slice(0, 40) : (W[e.tagName] ?? e.tagName.toLowerCase()).slice(0, 40);
}
function b(n) {
  return `${n.tagName}|${n.id}|${n.getAttribute("class") ?? ""}`;
}
function E(n) {
  let e = "";
  for (const t of n.childNodes) t.nodeType === 3 && (e += t.data);
  return e.replace(/\s+/g, " ").trim();
}
function M(n) {
  const e = [];
  for (const t of n.attributes) e.push(`${t.name}=${t.value}`);
  return `${n.tagName}[${e.sort().join(",")}]`;
}
function P(n) {
  return [...n.head.querySelectorAll("style")].map((e) => e.textContent ?? "").join(`
`);
}
function q(n, e) {
  return n.length === e.length && n.every((t, o) => t === e[o]);
}
function L(n, e) {
  let t = n.body;
  for (const o of e) {
    const s = t.children[o];
    if (!s) return null;
    t = s;
  }
  return t;
}
function G(n, e) {
  const t = n.createElement("template");
  return t.innerHTML = e, t.content.firstElementChild;
}
function A(n) {
  return (n.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 64);
}
function K(n, e, t) {
  const o = { ops: [], changes: [], remount: !1 }, s = (i) => [...i.querySelectorAll("script")].filter((r) => !t(r)).map((r) => r.outerHTML);
  if (!q(s(n), s(e)))
    return o.remount = !0, o.reason = "a script changed", o;
  U(n.body, e.body, [], o, e);
  for (const i of o.ops)
    if (i.op === "remove" ? !!L(n, i.path)?.querySelector("script") : /<script[\s/>]/i.test(i.html))
      return o.remount = !0, o.reason = "a changed block holds a script", o.ops = [], o.changes = [], o;
  const l = (i) => [...i.head.querySelectorAll("link[rel~='stylesheet']")].map(
    (r) => r.getAttribute("href") ?? ""
  );
  return q(l(n), l(e)) || o.changes.push({ kind: "style", label: "Stylesheet", target: "" }), P(n) !== P(e) && o.changes.push({ kind: "style", label: "Styles", target: "" }), o;
}
function j(n, e) {
  const t = n.length, o = e.length, s = [];
  for (let l = 0; l <= t; l++) s.push(new Array(o + 1).fill(0));
  for (let l = t - 1; l >= 0; l--) {
    const i = s[l], r = s[l + 1];
    for (let c = o - 1; c >= 0; c--)
      i[c] = b(n[l]) === b(e[c]) ? r[c + 1] + 1 : Math.max(r[c], i[c + 1]);
  }
  return s;
}
function R(n, e) {
  const t = [...e.children], o = [...n.children], s = j(t, o), l = new Array(t.length).fill(null);
  let i = 0, r = 0;
  for (; i < t.length && r < o.length; )
    b(t[i]) === b(o[r]) ? (l[i] = o[r], i++, r++) : s[i + 1][r] >= s[i][r + 1] ? i++ : r++;
  return l;
}
function Q(n, e, t) {
  let o = n.body, s = e.body;
  for (const l of t) {
    const i = s.children[l];
    if (!i) return null;
    const r = R(o, s)[l];
    if (!r) return null;
    o = r, s = i;
  }
  return o;
}
function U(n, e, t, o, s) {
  const l = [...n.children], i = [...e.children], r = l.length, c = i.length, h = j(l, i), a = [];
  let u = 0, p = 0;
  for (; u < r && p < c; )
    b(l[u]) === b(i[p]) ? (X(l[u], i[p], [...t, u], o, s), u++, p++) : h[u + 1][p] >= h[u][p + 1] ? (a.push({ op: "remove", at: u, el: l[u] }), u++) : (a.push({ op: "insert", at: u, el: i[p] }), p++);
  for (; u < r; )
    a.push({ op: "remove", at: u, el: l[u] }), u++;
  for (; p < c; )
    a.push({ op: "insert", at: u, el: i[p] }), p++;
  for (const d of a) {
    const f = [...t, d.at];
    d.op === "remove" ? (o.ops.push({ op: "remove", path: f }), o.changes.push({ kind: "removed", label: S(n.ownerDocument, d.el), target: "" })) : (o.ops.push({ op: "insert", path: f, html: d.el.outerHTML }), o.changes.push({ kind: "added", label: S(s, d.el), target: "" }));
  }
}
function X(n, e, t, o, s) {
  if (M(n) !== M(e) || E(n) !== E(e)) {
    o.ops.push({ op: "replace", path: t, html: e.outerHTML }), o.changes.push({ kind: "text", label: S(s, e), target: "" });
    return;
  }
  U(n, e, t, o, s);
}
function Y(n, e, t) {
  const o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  for (const i of e.ops) {
    const r = i.path.slice(0, -1).join("/"), c = s.get(r);
    c ? c.push(i) : s.set(r, [i]);
  }
  for (const [i, r] of s) {
    const c = i === "" ? [] : i.split("/").map(Number), h = Q(n, t, c), a = L(t, c);
    if (!h || !a || h.tagName !== a.tagName) return { applied: [], ok: !1 };
    const u = R(h, a), p = [...a.children];
    for (const f of r) {
      const m = f.path[f.path.length - 1];
      if (f.op === "insert" && m >= u.length) continue;
      const g = u[m], y = p[m];
      if (!g || !y || g.tagName !== y.tagName) return { applied: [], ok: !1 };
    }
    const d = [...r].sort((f, m) => {
      const g = f.path[f.path.length - 1], y = m.path[m.path.length - 1];
      return g !== y ? y - g : f.op === "insert" ? -1 : m.op === "insert" ? 1 : 0;
    });
    for (const f of d) {
      const m = f.path[f.path.length - 1];
      if (f.op === "remove") {
        u[m]?.remove();
        continue;
      }
      const g = G(n, f.html);
      if (!g) return { applied: [], ok: !1 };
      f.op === "replace" ? u[m].replaceWith(g) : h.insertBefore(g, u[m] ?? null), o.set(f, g);
    }
  }
  const l = [];
  for (const i of e.ops) {
    const r = o.get(i);
    r && l.push(r);
  }
  return { applied: l, ok: !0 };
}
function _(n, e) {
  const t = [...n.head.querySelectorAll("link[rel~='stylesheet']")], o = [...e.head.querySelectorAll("link[rel~='stylesheet']")], s = (r) => r.getAttribute("href") ?? "";
  for (const r of t) o.some((c) => s(c) === s(r)) || r.remove();
  for (const r of o)
    t.some((c) => s(c) === s(r) && c.isConnected) || n.head.append(r.cloneNode(!1));
  const l = [...n.head.querySelectorAll("style")], i = [...e.head.querySelectorAll("style")];
  for (let r = 0; r < Math.max(l.length, i.length); r++) {
    if (r >= i.length) {
      l[r]?.remove();
      continue;
    }
    const c = i[r]?.textContent ?? "";
    if (r >= l.length) {
      const h = n.createElement("style");
      h.textContent = c, n.head.append(h);
    } else l[r]?.textContent !== c && (l[r].textContent = c);
  }
}
function V(n, e) {
  const t = [...n.querySelectorAll("link[rel~='stylesheet']")];
  return Promise.all(
    t.map(
      (o) => new Promise((s) => {
        const l = o.cloneNode(!1), i = new URL(l.href);
        i.searchParams.set("v", String(e)), l.href = i.href;
        let r = null;
        const c = () => {
          r !== null && clearTimeout(r), o.remove(), s();
        };
        r = setTimeout(c, 2e3), l.addEventListener("load", c, { once: !0 }), l.addEventListener("error", c, { once: !0 }), o.after(l);
      })
    )
  ).then(() => {
  });
}
function D(n, e, t, o) {
  let s;
  try {
    s = new URL(n, o);
  } catch {
    return null;
  }
  const l = decodeURIComponent(s.pathname);
  return e.some((i) => l === `/${i}` || l.endsWith(`/${i}`)) ? (s.searchParams.set("v", String(t)), s.href) : null;
}
function z(n, e, t, o) {
  let s = null;
  const i = n.split(",").map((r) => {
    const c = r.trim().split(/\s+/), h = D(c[0] ?? "", e, t, o);
    return h === null ? r : (s = "", c[0] = h, c.join(" "));
  });
  return s === null ? null : i.join(", ");
}
function J(n, e, t) {
  const o = [], s = n.baseURI;
  let l = 0;
  for (const i of n.querySelectorAll("img,source,image")) {
    let r = !1;
    for (const h of ["src", "srcset", "href"]) {
      const a = i.getAttribute(h);
      if (a === null) continue;
      const u = h === "srcset" ? z(a, e, t, s) : D(a, e, t, s);
      u !== null && (i.setAttribute(h, u), r = !0);
    }
    if (!r) continue;
    const c = `i${++l}`;
    i.setAttribute("data-live", c), o.push({ kind: "image", label: S(n, i), target: c });
  }
  return o;
}
function Z(n, e) {
  const t = e.targets.get(n);
  t && tt(t);
}
function tt(n) {
  const e = matchMedia("(prefers-reduced-motion: reduce)").matches;
  n.scrollIntoView({ block: "start", behavior: e ? "auto" : "smooth" }), n.classList.add("live-ring");
  const t = n.style;
  t.outline = "2px solid currentColor", t.outlineOffset = "2px", setTimeout(() => {
    n.classList.remove("live-ring"), t.outline = "", t.outlineOffset = "";
  }, 1200);
}
function et(n) {
  const e = [];
  let t = n;
  for (; t?.parentElement && t !== document.body; )
    e.unshift([...t.parentElement.children].indexOf(t)), t = t.parentElement;
  return e.join("/");
}
function nt(n) {
  let e = null;
  for (const t of n.body.querySelectorAll("*")) {
    const o = t.getBoundingClientRect();
    if (o.bottom <= 0 || o.top >= innerHeight || I.test(getComputedStyle(t).position)) continue;
    const s = {
      path: et(t),
      offset: o.top,
      ...t.id ? { id: t.id } : {},
      ...t.textContent?.trim() ? { text: A(t) } : {}
    };
    if (o.top >= 0) return s;
    e ??= s;
  }
  return e;
}
function ot(n, e) {
  let t = null;
  if (e.id && (t = n.getElementById(e.id)), !t && e.path !== "") {
    const o = L(n, e.path.split("/").map(Number));
    o && (!e.text || A(o) === e.text) && (t = o);
  }
  if (!t && e.text) {
    for (const o of n.body.querySelectorAll("*"))
      if (A(o) === e.text) {
        t = o;
        break;
      }
  }
  return !t || I.test(getComputedStyle(t).position) ? !1 : (scrollTo(scrollX, t.getBoundingClientRect().top + scrollY - e.offset), !0);
}
function rt() {
  const n = /^\/a\/[^/]+\/(.*)$/.exec(location.pathname);
  if (!n) return "";
  try {
    return decodeURIComponent(n[1] ?? "");
  } catch {
    return n[1] ?? "";
  }
}
const st = (n) => n.split("/").pop()?.replace(k, "") || "Stylesheet", lt = (n) => n.tagName === "SCRIPT" && F.test(n.getAttribute("src") ?? "");
let w = !1, x = [];
async function it(n, e, t) {
  const o = e;
  if (n === "live.jump") {
    typeof o?.target == "string" && Z(o.target, t);
    return;
  }
  const s = Array.isArray(o?.paths) ? o.paths.filter((l) => typeof l == "string") : [];
  if (s.length !== 0) {
    if (w) {
      x.push(...s);
      return;
    }
    w = !0;
    try {
      const l = await ct(s, t);
      l.remount ? N("page.remount", { anchor: l.anchor }) : N("page.patched", { changes: l.changes });
    } finally {
      if (w = !1, x.length > 0) {
        const l = x;
        x = [], it("files.changed", { paths: l }, t);
      }
    }
  }
}
async function ct(n, e) {
  const t = [...new Set(n)].sort(), o = rt(), s = (a) => o === "" ? H.test(a) : a === o, l = () => nt(document), i = t.filter((a) => !k.test(a) && !$.test(a) && !s(a));
  if (i.length > 0) return { remount: !0, anchor: l(), reason: `${i[0]} changed` };
  e.targets.clear();
  const r = [];
  if (t.some(s)) {
    let a;
    try {
      const u = await fetch(location.href, { cache: "no-store" });
      if (!u.ok)
        return { remount: !0, anchor: l(), reason: `the entry answered ${u.status}` };
      a = await u.text();
    } catch {
      return { remount: !0, anchor: l(), reason: "the entry did not load" };
    }
    if (a !== e.baseline) {
      const u = new DOMParser().parseFromString(e.baseline, "text/html"), p = new DOMParser().parseFromString(a, "text/html"), d = K(u, p, lt);
      if (d.remount) return { remount: !0, anchor: l(), reason: d.reason };
      const f = l();
      e.version++;
      const { applied: m, ok: g } = Y(document, d, u);
      if (!g) return { remount: !0, anchor: f, reason: "the live page left its baseline" };
      _(document, p);
      let y = 0;
      for (let v = 0; v < d.ops.length; v++) {
        const B = d.ops[v], C = d.changes[v];
        if (!C || B.op === "remove") continue;
        const O = m[y++];
        if (!O) continue;
        const T = `c${v + 1}`;
        C.target = T, e.targets.set(T, O);
      }
      r.push(...d.changes), e.baseline = a, f && ot(document, f);
    }
  }
  const c = t.filter((a) => k.test(a));
  if (c.length > 0) {
    e.version++, await V(document, e.version);
    for (const a of c) r.push({ kind: "style", label: st(a), target: "" });
  }
  const h = t.filter((a) => $.test(a));
  if (h.length > 0) {
    e.version++;
    for (const a of J(document, h, e.version)) {
      const u = document.querySelector(`[data-live="${a.target}"]`);
      u && e.targets.set(a.target, u), r.push(a);
    }
  }
  return { changes: r };
}
export {
  nt as anchorOf,
  Y as applyPatch,
  Z as jump,
  it as onHost,
  ct as patchSelf,
  et as pathOf,
  K as planPatch,
  J as refreshImages,
  ot as restoreAnchor,
  tt as ring,
  V as swapStyles
};
