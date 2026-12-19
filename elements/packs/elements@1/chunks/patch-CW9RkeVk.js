import { p as N } from "./sync-C7ZuKi9e.js";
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
function S(n, t) {
  let e = "";
  for (const r of n.querySelectorAll("h1,h2,h3,h4"))
    (r.contains(t) || (r.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) && (e = (r.textContent ?? "").replace(/\s+/g, " ").trim());
  return e !== "" ? e.slice(0, 40) : (W[t.tagName] ?? t.tagName.toLowerCase()).slice(0, 40);
}
function b(n) {
  return `${n.tagName}|${n.id}|${n.getAttribute("class") ?? ""}`;
}
function E(n) {
  let t = "";
  for (const e of n.childNodes) e.nodeType === 3 && (t += e.data);
  return t.replace(/\s+/g, " ").trim();
}
function M(n) {
  const t = [];
  for (const e of n.attributes) t.push(`${e.name}=${e.value}`);
  return `${n.tagName}[${t.sort().join(",")}]`;
}
function P(n) {
  return [...n.head.querySelectorAll("style")].map((t) => t.textContent ?? "").join(`
`);
}
function q(n, t) {
  return n.length === t.length && n.every((e, o) => e === t[o]);
}
function L(n, t) {
  let e = n.body;
  for (const o of t) {
    const r = e.children[o];
    if (!r) return null;
    e = r;
  }
  return e;
}
function G(n, t) {
  const e = n.createElement("template");
  return e.innerHTML = t, e.content.firstElementChild;
}
function A(n) {
  return (n.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 64);
}
function K(n, t, e) {
  const o = { ops: [], changes: [], remount: !1 }, r = (i) => [...i.querySelectorAll("script")].filter((s) => !e(s)).map((s) => s.outerHTML);
  if (!q(r(n), r(t)))
    return o.remount = !0, o.reason = "a script changed", o;
  U(n.body, t.body, [], o, t);
  for (const i of o.ops)
    if (i.op === "remove" ? !!L(n, i.path)?.querySelector("script") : /<script[\s/>]/i.test(i.html))
      return o.remount = !0, o.reason = "a changed block holds a script", o.ops = [], o.changes = [], o;
  const l = (i) => [...i.head.querySelectorAll("link[rel~='stylesheet']")].map(
    (s) => s.getAttribute("href") ?? ""
  );
  return q(l(n), l(t)) || o.changes.push({ kind: "style", label: "Stylesheet", target: "" }), P(n) !== P(t) && o.changes.push({ kind: "style", label: "Styles", target: "" }), o;
}
function j(n, t) {
  const e = n.length, o = t.length, r = [];
  for (let l = 0; l <= e; l++) r.push(new Array(o + 1).fill(0));
  for (let l = e - 1; l >= 0; l--) {
    const i = r[l], s = r[l + 1];
    for (let c = o - 1; c >= 0; c--)
      i[c] = b(n[l]) === b(t[c]) ? s[c + 1] + 1 : Math.max(s[c], i[c + 1]);
  }
  return r;
}
function R(n, t) {
  const e = [...t.children], o = [...n.children], r = j(e, o), l = new Array(e.length).fill(null);
  let i = 0, s = 0;
  for (; i < e.length && s < o.length; )
    b(e[i]) === b(o[s]) ? (l[i] = o[s], i++, s++) : r[i + 1][s] >= r[i][s + 1] ? i++ : s++;
  return l;
}
function Q(n, t, e) {
  let o = n.body, r = t.body;
  for (const l of e) {
    const i = r.children[l];
    if (!i) return null;
    const s = R(o, r)[l];
    if (!s) return null;
    o = s, r = i;
  }
  return o;
}
function U(n, t, e, o, r) {
  const l = [...n.children], i = [...t.children], s = l.length, c = i.length, h = j(l, i), a = [];
  let u = 0, p = 0;
  for (; u < s && p < c; )
    b(l[u]) === b(i[p]) ? (X(l[u], i[p], [...e, u], o, r), u++, p++) : h[u + 1][p] >= h[u][p + 1] ? (a.push({ op: "remove", at: u, el: l[u] }), u++) : (a.push({ op: "insert", at: u, el: i[p] }), p++);
  for (; u < s; )
    a.push({ op: "remove", at: u, el: l[u] }), u++;
  for (; p < c; )
    a.push({ op: "insert", at: u, el: i[p] }), p++;
  for (const d of a) {
    const f = [...e, d.at];
    d.op === "remove" ? (o.ops.push({ op: "remove", path: f }), o.changes.push({ kind: "removed", label: S(n.ownerDocument, d.el), target: "" })) : (o.ops.push({ op: "insert", path: f, html: d.el.outerHTML }), o.changes.push({ kind: "added", label: S(r, d.el), target: "" }));
  }
}
function X(n, t, e, o, r) {
  if (M(n) !== M(t) || E(n) !== E(t)) {
    o.ops.push({ op: "replace", path: e, html: t.outerHTML }), o.changes.push({ kind: "text", label: S(r, t), target: "" });
    return;
  }
  U(n, t, e, o, r);
}
function Y(n, t, e) {
  const o = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map();
  for (const i of t.ops) {
    const s = i.path.slice(0, -1).join("/"), c = r.get(s);
    c ? c.push(i) : r.set(s, [i]);
  }
  for (const [i, s] of r) {
    const c = i === "" ? [] : i.split("/").map(Number), h = Q(n, e, c), a = L(e, c);
    if (!h || !a || h.tagName !== a.tagName) return { applied: [], ok: !1 };
    const u = R(h, a), p = [...a.children];
    for (const f of s) {
      const m = f.path[f.path.length - 1];
      if (f.op === "insert" && m >= u.length) continue;
      const g = u[m], y = p[m];
      if (!g || !y || g.tagName !== y.tagName) return { applied: [], ok: !1 };
    }
    const d = [...s].sort((f, m) => {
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
  for (const i of t.ops) {
    const s = o.get(i);
    s && l.push(s);
  }
  return { applied: l, ok: !0 };
}
function _(n, t) {
  const e = [...n.head.querySelectorAll("link[rel~='stylesheet']")], o = [...t.head.querySelectorAll("link[rel~='stylesheet']")], r = (s) => s.getAttribute("href") ?? "";
  for (const s of e) o.some((c) => r(c) === r(s)) || s.remove();
  for (const s of o)
    e.some((c) => r(c) === r(s) && c.isConnected) || n.head.append(s.cloneNode(!1));
  const l = [...n.head.querySelectorAll("style")], i = [...t.head.querySelectorAll("style")];
  for (let s = 0; s < Math.max(l.length, i.length); s++) {
    if (s >= i.length) {
      l[s]?.remove();
      continue;
    }
    const c = i[s]?.textContent ?? "";
    if (s >= l.length) {
      const h = n.createElement("style");
      h.textContent = c, n.head.append(h);
    } else l[s]?.textContent !== c && (l[s].textContent = c);
  }
}
function V(n, t) {
  const e = [...n.querySelectorAll("link[rel~='stylesheet']")];
  return Promise.all(
    e.map(
      (o) => new Promise((r) => {
        const l = o.cloneNode(!1), i = new URL(l.href);
        i.searchParams.set("v", String(t)), l.href = i.href;
        let s = null;
        const c = () => {
          s !== null && clearTimeout(s), o.remove(), r();
        };
        s = setTimeout(c, 2e3), l.addEventListener("load", c, { once: !0 }), l.addEventListener("error", c, { once: !0 }), o.after(l);
      })
    )
  ).then(() => {
  });
}
function D(n, t, e, o) {
  let r;
  try {
    r = new URL(n, o);
  } catch {
    return null;
  }
  const l = decodeURIComponent(r.pathname);
  return t.some((i) => l === `/${i}` || l.endsWith(`/${i}`)) ? (r.searchParams.set("v", String(e)), r.href) : null;
}
function z(n, t, e, o) {
  let r = null;
  const i = n.split(",").map((s) => {
    const c = s.trim().split(/\s+/), h = D(c[0] ?? "", t, e, o);
    return h === null ? s : (r = "", c[0] = h, c.join(" "));
  });
  return r === null ? null : i.join(", ");
}
function J(n, t, e) {
  const o = [], r = n.baseURI;
  let l = 0;
  for (const i of n.querySelectorAll("img,source,image")) {
    let s = !1;
    for (const h of ["src", "srcset", "href"]) {
      const a = i.getAttribute(h);
      if (a === null) continue;
      const u = h === "srcset" ? z(a, t, e, r) : D(a, t, e, r);
      u !== null && (i.setAttribute(h, u), s = !0);
    }
    if (!s) continue;
    const c = `i${++l}`;
    i.setAttribute("data-live", c), o.push({ kind: "image", label: S(n, i), target: c });
  }
  return o;
}
function Z(n, t) {
  const e = t.targets.get(n);
  if (!e) return;
  const o = matchMedia("(prefers-reduced-motion: reduce)").matches;
  e.scrollIntoView({ block: "start", behavior: o ? "auto" : "smooth" }), e.classList.add("live-ring");
  const r = e.style;
  r.outline = "2px solid currentColor", r.outlineOffset = "2px", setTimeout(() => {
    e.classList.remove("live-ring"), r.outline = "", r.outlineOffset = "";
  }, 1200);
}
function ee(n) {
  const t = [];
  let e = n;
  for (; e?.parentElement && e !== document.body; )
    t.unshift([...e.parentElement.children].indexOf(e)), e = e.parentElement;
  return t.join("/");
}
function te(n) {
  let t = null;
  for (const e of n.body.querySelectorAll("*")) {
    const o = e.getBoundingClientRect();
    if (o.bottom <= 0 || o.top >= innerHeight || I.test(getComputedStyle(e).position)) continue;
    const r = {
      path: ee(e),
      offset: o.top,
      ...e.id ? { id: e.id } : {},
      ...e.textContent?.trim() ? { text: A(e) } : {}
    };
    if (o.top >= 0) return r;
    t ??= r;
  }
  return t;
}
function ne(n, t) {
  let e = null;
  if (t.id && (e = n.getElementById(t.id)), !e && t.path !== "") {
    const o = L(n, t.path.split("/").map(Number));
    o && (!t.text || A(o) === t.text) && (e = o);
  }
  if (!e && t.text) {
    for (const o of n.body.querySelectorAll("*"))
      if (A(o) === t.text) {
        e = o;
        break;
      }
  }
  return !e || I.test(getComputedStyle(e).position) ? !1 : (scrollTo(scrollX, e.getBoundingClientRect().top + scrollY - t.offset), !0);
}
function oe() {
  const n = /^\/a\/[^/]+\/(.*)$/.exec(location.pathname);
  if (!n) return "";
  try {
    return decodeURIComponent(n[1] ?? "");
  } catch {
    return n[1] ?? "";
  }
}
const re = (n) => n.split("/").pop()?.replace(k, "") || "Stylesheet", se = (n) => n.tagName === "SCRIPT" && F.test(n.getAttribute("src") ?? "");
let w = !1, x = [];
async function le(n, t, e) {
  const o = t;
  if (n === "live.jump") {
    typeof o?.target == "string" && Z(o.target, e);
    return;
  }
  const r = Array.isArray(o?.paths) ? o.paths.filter((l) => typeof l == "string") : [];
  if (r.length !== 0) {
    if (w) {
      x.push(...r);
      return;
    }
    w = !0;
    try {
      const l = await ie(r, e);
      l.remount ? N("page.remount", { anchor: l.anchor }) : N("page.patched", { changes: l.changes });
    } finally {
      if (w = !1, x.length > 0) {
        const l = x;
        x = [], le("files.changed", { paths: l }, e);
      }
    }
  }
}
async function ie(n, t) {
  const e = [...new Set(n)].sort(), o = oe(), r = (a) => o === "" ? H.test(a) : a === o, l = () => te(document), i = e.filter((a) => !k.test(a) && !$.test(a) && !r(a));
  if (i.length > 0) return { remount: !0, anchor: l(), reason: `${i[0]} changed` };
  t.targets.clear();
  const s = [];
  if (e.some(r)) {
    let a;
    try {
      const u = await fetch(location.href, { cache: "no-store" });
      if (!u.ok)
        return { remount: !0, anchor: l(), reason: `the entry answered ${u.status}` };
      a = await u.text();
    } catch {
      return { remount: !0, anchor: l(), reason: "the entry did not load" };
    }
    if (a !== t.baseline) {
      const u = new DOMParser().parseFromString(t.baseline, "text/html"), p = new DOMParser().parseFromString(a, "text/html"), d = K(u, p, se);
      if (d.remount) return { remount: !0, anchor: l(), reason: d.reason };
      const f = l();
      t.version++;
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
        C.target = T, t.targets.set(T, O);
      }
      s.push(...d.changes), t.baseline = a, f && ne(document, f);
    }
  }
  const c = e.filter((a) => k.test(a));
  if (c.length > 0) {
    t.version++, await V(document, t.version);
    for (const a of c) s.push({ kind: "style", label: re(a), target: "" });
  }
  const h = e.filter((a) => $.test(a));
  if (h.length > 0) {
    t.version++;
    for (const a of J(document, h, t.version)) {
      const u = document.querySelector(`[data-live="${a.target}"]`);
      u && t.targets.set(a.target, u), s.push(a);
    }
  }
  return { changes: s };
}
export {
  te as anchorOf,
  Y as applyPatch,
  Z as jump,
  le as onHost,
  ie as patchSelf,
  ee as pathOf,
  K as planPatch,
  J as refreshImages,
  ne as restoreAnchor,
  V as swapStyles
};
