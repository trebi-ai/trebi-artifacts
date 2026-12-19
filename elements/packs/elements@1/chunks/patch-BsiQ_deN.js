const S = /\.css$/i, O = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i, U = /\.html?$/i, M = /fixed|sticky/, D = /\/(live|board)\.js(\?|$)/i, B = {
  IMG: "Image",
  P: "Paragraph",
  UL: "List",
  OL: "List",
  TABLE: "Table",
  BLOCKQUOTE: "Quote",
  PRE: "Code",
  DL: "List"
};
function x(n, t) {
  let e = "";
  for (const s of n.querySelectorAll("h1,h2,h3,h4"))
    (s.contains(t) || (s.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) && (e = (s.textContent ?? "").replace(/\s+/g, " ").trim());
  return e !== "" ? e.slice(0, 40) : (B[t.tagName] ?? t.tagName.toLowerCase()).slice(0, 40);
}
function b(n) {
  return `${n.tagName}|${n.id}|${n.getAttribute("class") ?? ""}`;
}
function T(n) {
  let t = "";
  for (const e of n.childNodes) e.nodeType === 3 && (t += e.data);
  return t.replace(/\s+/g, " ").trim();
}
function N(n) {
  const t = [];
  for (const e of n.attributes) t.push(`${e.name}=${e.value}`);
  return `${n.tagName}[${t.sort().join(",")}]`;
}
function $(n) {
  return [...n.head.querySelectorAll("style")].map((t) => t.textContent ?? "").join(`
`);
}
function E(n, t) {
  return n.length === t.length && n.every((e, o) => e === t[o]);
}
function w(n, t) {
  let e = n.body;
  for (const o of t) {
    const s = e.children[o];
    if (!s) return null;
    e = s;
  }
  return e;
}
function H(n, t) {
  const e = n.createElement("template");
  return e.innerHTML = t, e.content.firstElementChild;
}
function k(n) {
  return (n.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 64);
}
function F(n, t, e) {
  const o = { ops: [], changes: [], remount: !1 }, s = (l) => [...l.querySelectorAll("script")].filter((r) => !e(r)).map((r) => r.outerHTML);
  if (!E(s(n), s(t)))
    return o.remount = !0, o.reason = "a script changed", o;
  q(n.body, t.body, [], o, t);
  for (const l of o.ops)
    if (l.op === "remove" ? !!w(n, l.path)?.querySelector("script") : /<script[\s/>]/i.test(l.html))
      return o.remount = !0, o.reason = "a changed block holds a script", o.ops = [], o.changes = [], o;
  const i = (l) => [...l.head.querySelectorAll("link[rel~='stylesheet']")].map(
    (r) => r.getAttribute("href") ?? ""
  );
  return E(i(n), i(t)) || o.changes.push({ kind: "style", label: "Stylesheet", target: "" }), $(n) !== $(t) && o.changes.push({ kind: "style", label: "Styles", target: "" }), o;
}
function P(n, t) {
  const e = n.length, o = t.length, s = [];
  for (let i = 0; i <= e; i++) s.push(new Array(o + 1).fill(0));
  for (let i = e - 1; i >= 0; i--) {
    const l = s[i], r = s[i + 1];
    for (let c = o - 1; c >= 0; c--)
      l[c] = b(n[i]) === b(t[c]) ? r[c + 1] + 1 : Math.max(r[c], l[c + 1]);
  }
  return s;
}
function I(n, t) {
  const e = [...t.children], o = [...n.children], s = P(e, o), i = new Array(e.length).fill(null);
  let l = 0, r = 0;
  for (; l < e.length && r < o.length; )
    b(e[l]) === b(o[r]) ? (i[l] = o[r], l++, r++) : s[l + 1][r] >= s[l][r + 1] ? l++ : r++;
  return i;
}
function W(n, t, e) {
  let o = n.body, s = t.body;
  for (const i of e) {
    const l = s.children[i];
    if (!l) return null;
    const r = I(o, s)[i];
    if (!r) return null;
    o = r, s = l;
  }
  return o;
}
function q(n, t, e, o, s) {
  const i = [...n.children], l = [...t.children], r = i.length, c = l.length, h = P(i, l), a = [];
  let u = 0, p = 0;
  for (; u < r && p < c; )
    b(i[u]) === b(l[p]) ? (G(i[u], l[p], [...e, u], o, s), u++, p++) : h[u + 1][p] >= h[u][p + 1] ? (a.push({ op: "remove", at: u, el: i[u] }), u++) : (a.push({ op: "insert", at: u, el: l[p] }), p++);
  for (; u < r; )
    a.push({ op: "remove", at: u, el: i[u] }), u++;
  for (; p < c; )
    a.push({ op: "insert", at: u, el: l[p] }), p++;
  for (const d of a) {
    const f = [...e, d.at];
    d.op === "remove" ? (o.ops.push({ op: "remove", path: f }), o.changes.push({ kind: "removed", label: x(n.ownerDocument, d.el), target: "" })) : (o.ops.push({ op: "insert", path: f, html: d.el.outerHTML }), o.changes.push({ kind: "added", label: x(s, d.el), target: "" }));
  }
}
function G(n, t, e, o, s) {
  if (N(n) !== N(t) || T(n) !== T(t)) {
    o.ops.push({ op: "replace", path: e, html: t.outerHTML }), o.changes.push({ kind: "text", label: x(s, t), target: "" });
    return;
  }
  q(n, t, e, o, s);
}
function K(n, t, e) {
  const o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
  for (const l of t.ops) {
    const r = l.path.slice(0, -1).join("/"), c = s.get(r);
    c ? c.push(l) : s.set(r, [l]);
  }
  for (const [l, r] of s) {
    const c = l === "" ? [] : l.split("/").map(Number), h = W(n, e, c), a = w(e, c);
    if (!h || !a || h.tagName !== a.tagName) return { applied: [], ok: !1 };
    const u = I(h, a), p = [...a.children];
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
      const g = H(n, f.html);
      if (!g) return { applied: [], ok: !1 };
      f.op === "replace" ? u[m].replaceWith(g) : h.insertBefore(g, u[m] ?? null), o.set(f, g);
    }
  }
  const i = [];
  for (const l of t.ops) {
    const r = o.get(l);
    r && i.push(r);
  }
  return { applied: i, ok: !0 };
}
function Q(n, t) {
  const e = [...n.head.querySelectorAll("link[rel~='stylesheet']")], o = [...t.head.querySelectorAll("link[rel~='stylesheet']")], s = (r) => r.getAttribute("href") ?? "";
  for (const r of e) o.some((c) => s(c) === s(r)) || r.remove();
  for (const r of o)
    e.some((c) => s(c) === s(r) && c.isConnected) || n.head.append(r.cloneNode(!1));
  const i = [...n.head.querySelectorAll("style")], l = [...t.head.querySelectorAll("style")];
  for (let r = 0; r < Math.max(i.length, l.length); r++) {
    if (r >= l.length) {
      i[r]?.remove();
      continue;
    }
    const c = l[r]?.textContent ?? "";
    if (r >= i.length) {
      const h = n.createElement("style");
      h.textContent = c, n.head.append(h);
    } else i[r]?.textContent !== c && (i[r].textContent = c);
  }
}
function X(n, t) {
  const e = [...n.querySelectorAll("link[rel~='stylesheet']")];
  return Promise.all(
    e.map(
      (o) => new Promise((s) => {
        const i = o.cloneNode(!1), l = new URL(i.href);
        l.searchParams.set("v", String(t)), i.href = l.href;
        let r = null;
        const c = () => {
          r !== null && clearTimeout(r), o.remove(), s();
        };
        r = setTimeout(c, 2e3), i.addEventListener("load", c, { once: !0 }), i.addEventListener("error", c, { once: !0 }), o.after(i);
      })
    )
  ).then(() => {
  });
}
function j(n, t, e, o) {
  let s;
  try {
    s = new URL(n, o);
  } catch {
    return null;
  }
  const i = decodeURIComponent(s.pathname);
  return t.some((l) => i === `/${l}` || i.endsWith(`/${l}`)) ? (s.searchParams.set("v", String(e)), s.href) : null;
}
function Y(n, t, e, o) {
  let s = null;
  const l = n.split(",").map((r) => {
    const c = r.trim().split(/\s+/), h = j(c[0] ?? "", t, e, o);
    return h === null ? r : (s = "", c[0] = h, c.join(" "));
  });
  return s === null ? null : l.join(", ");
}
function _(n, t, e) {
  const o = [], s = n.baseURI;
  let i = 0;
  for (const l of n.querySelectorAll("img,source,image")) {
    let r = !1;
    for (const h of ["src", "srcset", "href"]) {
      const a = l.getAttribute(h);
      if (a === null) continue;
      const u = h === "srcset" ? Y(a, t, e, s) : j(a, t, e, s);
      u !== null && (l.setAttribute(h, u), r = !0);
    }
    if (!r) continue;
    const c = `i${++i}`;
    l.setAttribute("data-live", c), o.push({ kind: "image", label: x(n, l), target: c });
  }
  return o;
}
function ne(n, t) {
  const e = t.targets.get(n);
  if (!e) return;
  const o = matchMedia("(prefers-reduced-motion: reduce)").matches;
  e.scrollIntoView({ block: "start", behavior: o ? "auto" : "smooth" }), e.classList.add("live-ring");
  const s = e.style;
  s.outline = "2px solid currentColor", s.outlineOffset = "2px", setTimeout(() => {
    e.classList.remove("live-ring"), s.outline = "", s.outlineOffset = "";
  }, 1200);
}
function V(n) {
  const t = [];
  let e = n;
  for (; e?.parentElement && e !== document.body; )
    t.unshift([...e.parentElement.children].indexOf(e)), e = e.parentElement;
  return t.join("/");
}
function z(n) {
  let t = null;
  for (const e of n.body.querySelectorAll("*")) {
    const o = e.getBoundingClientRect();
    if (o.bottom <= 0 || o.top >= innerHeight || M.test(getComputedStyle(e).position)) continue;
    const s = {
      path: V(e),
      offset: o.top,
      ...e.id ? { id: e.id } : {},
      ...e.textContent?.trim() ? { text: k(e) } : {}
    };
    if (o.top >= 0) return s;
    t ??= s;
  }
  return t;
}
function J(n, t) {
  let e = null;
  if (t.id && (e = n.getElementById(t.id)), !e && t.path !== "") {
    const o = w(n, t.path.split("/").map(Number));
    o && (!t.text || k(o) === t.text) && (e = o);
  }
  if (!e && t.text) {
    for (const o of n.body.querySelectorAll("*"))
      if (k(o) === t.text) {
        e = o;
        break;
      }
  }
  return !e || M.test(getComputedStyle(e).position) ? !1 : (scrollTo(scrollX, e.getBoundingClientRect().top + scrollY - t.offset), !0);
}
function Z() {
  const n = /^\/a\/[^/]+\/(.*)$/.exec(location.pathname);
  if (!n) return "";
  try {
    return decodeURIComponent(n[1] ?? "");
  } catch {
    return n[1] ?? "";
  }
}
const ee = (n) => n.split("/").pop()?.replace(S, "") || "Stylesheet", te = (n) => n.tagName === "SCRIPT" && D.test(n.getAttribute("src") ?? "");
async function oe(n, t) {
  const e = [...new Set(n)].sort(), o = Z(), s = (a) => o === "" ? U.test(a) : a === o, i = () => z(document), l = e.filter((a) => !S.test(a) && !O.test(a) && !s(a));
  if (l.length > 0) return { remount: !0, anchor: i(), reason: `${l[0]} changed` };
  t.targets.clear();
  const r = [];
  if (e.some(s)) {
    let a;
    try {
      const u = await fetch(location.href, { cache: "no-store" });
      if (!u.ok)
        return { remount: !0, anchor: i(), reason: `the entry answered ${u.status}` };
      a = await u.text();
    } catch {
      return { remount: !0, anchor: i(), reason: "the entry did not load" };
    }
    if (a !== t.baseline) {
      const u = new DOMParser().parseFromString(t.baseline, "text/html"), p = new DOMParser().parseFromString(a, "text/html"), d = F(u, p, te);
      if (d.remount) return { remount: !0, anchor: i(), reason: d.reason };
      const f = i();
      t.version++;
      const { applied: m, ok: g } = K(document, d, u);
      if (!g) return { remount: !0, anchor: f, reason: "the live page left its baseline" };
      Q(document, p);
      let y = 0;
      for (let v = 0; v < d.ops.length; v++) {
        const R = d.ops[v], A = d.changes[v];
        if (!A || R.op === "remove") continue;
        const L = m[y++];
        if (!L) continue;
        const C = `c${v + 1}`;
        A.target = C, t.targets.set(C, L);
      }
      r.push(...d.changes), t.baseline = a, f && J(document, f);
    }
  }
  const c = e.filter((a) => S.test(a));
  if (c.length > 0) {
    t.version++, await X(document, t.version);
    for (const a of c) r.push({ kind: "style", label: ee(a), target: "" });
  }
  const h = e.filter((a) => O.test(a));
  if (h.length > 0) {
    t.version++;
    for (const a of _(document, h, t.version)) {
      const u = document.querySelector(`[data-live="${a.target}"]`);
      u && t.targets.set(a.target, u), r.push(a);
    }
  }
  return { changes: r };
}
export {
  z as anchorOf,
  K as applyPatch,
  ne as jump,
  oe as patchSelf,
  V as pathOf,
  F as planPatch,
  _ as refreshImages,
  J as restoreAnchor,
  X as swapStyles
};
