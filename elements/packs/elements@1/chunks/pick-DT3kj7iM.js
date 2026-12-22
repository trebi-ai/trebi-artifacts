import { p } from "./sync-D1qdORgd.js";
function z(t, e, n, o) {
  const r = Math.min(t.w / e.w, t.h / e.h), s = {
    fill: 0,
    contain: r,
    "scale-down": Math.min(r, 1),
    cover: Math.max(t.w / e.w, t.h / e.h),
    none: 1
  }[n], i = s > 0 ? e.w * s : t.w, c = s > 0 ? e.h * s : t.h, [l, u = "50%"] = o.split(/\s+/), a = (h, f) => h.endsWith("px") ? Number.parseFloat(h) : f * (Number.parseFloat(h) / 100);
  return { x: t.x + a(l ?? "50%", t.w - i), y: t.y + a(u, t.h - c), w: i, h: c };
}
function tt(t, e, n, o, r) {
  const s = z(t, e, n, o), i = r.x - s.x, c = r.y - s.y;
  if (i < 0 || c < 0 || i >= s.w || c >= s.h) return null;
  const l = Math.min(e.w - 1, Math.floor(i / s.w * e.w)), u = Math.min(e.h - 1, Math.floor(c / s.h * e.h));
  return { natural: e, x: l, y: u, fx: l / e.w, fy: u / e.h };
}
function et(t, e, n, o, r) {
  const s = z(t, e, n, o), i = Math.max(0, Math.floor((r.x - s.x) / s.w * e.w)), c = Math.max(0, Math.floor((r.y - s.y) / s.h * e.h)), l = Math.min(e.w, Math.ceil((r.x + r.w - s.x) / s.w * e.w)), u = Math.min(e.h, Math.ceil((r.y + r.h - s.y) / s.h * e.h));
  return l > i && u > c ? { x: i, y: c, w: l - i, h: u - c } : null;
}
const $ = 96, Y = 12, T = 8, nt = `
:host { position: fixed; z-index: 2147483647; display: none; box-sizing: border-box; border: 2px solid var(--t-foreground, #000); border-radius: 50%; background-repeat: no-repeat; background-color: var(--t-background, #fff); image-rendering: pixelated; pointer-events: none; transform: translate(-50%, -50%); }
:host > i { position: absolute; background: var(--t-foreground, #000); box-shadow: 0 0 0 1px var(--t-background, #fff); }
.v { left: 50%; top: 0; width: 1px; height: 100%; }
.h { top: 50%; left: 0; height: 1px; width: 100%; }
output { position: absolute; left: 50%; top: calc(100% + 4px * var(--k)); transform: translateX(-50%); padding: calc(1px * var(--k)) calc(7px * var(--k)); border-radius: 999px; background: var(--t-foreground, #000); color: var(--t-background, #fff); font: 600 calc(11px * var(--k)) / 1.4 var(--t-font-sans, system-ui); white-space: nowrap; }
`;
class ot {
  #t;
  #e;
  constructor(e) {
    const n = e.createElement("t-comment-loupe");
    n.setAttribute("data-comment-ui", ""), n.setAttribute("aria-hidden", "true");
    const o = n.attachShadow({ mode: "open" });
    o.innerHTML = `<style>${nt}</style><i class="v"></i><i class="h"></i><output></output>`, e.documentElement.append(n), this.#t = n, this.#e = o.querySelector("output");
  }
  /** Shows the picture around the pixel px. `at` is the pointer, in the coordinates of the viewport. `zoom` is the scale of the frame on the screen: the loupe keeps its size in screen pixels. */
  show(e, n, o, r) {
    const s = 1 / r, i = $ * s, c = i / 2 + 4 * s, l = Math.max(c, Math.min(innerWidth - c, n.x + ($ / 2 + Y) * s)), u = Math.max(c, Math.min(innerHeight - c, n.y - ($ / 2 + Y) * s)), a = (h) => ($ / 2 - (h + 0.5) * T) * s;
    this.#t.style.cssText = `display:block;width:${i}px;height:${i}px;left:${l}px;top:${u}px;--k:${s};background-image:url(${JSON.stringify(e.currentSrc)});background-size:${o.natural.w * T * s}px ${o.natural.h * T * s}px;background-position:${a(o.x)}px ${a(o.y)}px`, this.#e.textContent = `${o.x}, ${o.y} px`;
  }
  hide() {
    this.#t.style.display = "none";
  }
}
const S = 2, I = 80, rt = /^([a-z][a-z0-9-]*)(?::nth-of-type\((\d+)\))?$/, q = (t) => t.localName === "t-comment-pins" || t.localName === "t-comment-loupe" || t.localName === "script" && (t.getAttribute("src") ?? "").startsWith("/_t/"), H = (t) => t.replace(/\s+/g, " ").trim(), F = (t, e) => [...t.children].filter((n) => !q(n) && n.localName === e);
function w(t) {
  const e = t.getBoundingClientRect(), n = t.getAttribute("data-oid"), o = [];
  for (let r = t; r?.parentElement && r.parentElement !== document.documentElement; r = r.parentElement) {
    const s = F(r.parentElement, r.localName);
    o.unshift(
      s.length > 1 ? `${r.localName}:nth-of-type(${s.indexOf(r) + 1})` : r.localName
    );
  }
  return {
    ...n ? { oid: n } : {},
    ...t.id ? { id: t.id } : {},
    path: o.join(" > "),
    tag: t.localName,
    text: H(t.textContent ?? "").slice(0, I),
    box: {
      x: Math.round(e.left + scrollX),
      y: Math.round(e.top + scrollY),
      w: Math.round(e.width),
      h: Math.round(e.height)
    }
  };
}
function st(t) {
  if (!t) return null;
  let e = document.body;
  for (const n of t.split(" > ")) {
    const o = rt.exec(n);
    if (!o || !e) return null;
    const r = Number(o[2] ?? 0);
    if (o[2] !== void 0 && r < 1) return null;
    e = F(e, o[1])[r ? r - 1 : 0] ?? null;
  }
  return e;
}
function C(t) {
  if (t.oid) {
    const n = document.querySelectorAll(`[data-oid="${CSS.escape(t.oid)}"]`);
    if (n.length === 1) return n[0] ?? null;
  }
  if (t.id) {
    const n = document.querySelector(`#${CSS.escape(t.id)}`);
    if (n) return n;
  }
  const e = t.path ? st(t.path) : null;
  if (e && e.localName === t.tag) return e;
  if (t.text && t.tag) {
    const n = [...document.getElementsByTagName(t.tag)].filter(
      (o) => !q(o) && H(o.textContent ?? "").slice(0, I) === t.text
    );
    if (n.length === 1) return n[0] ?? null;
  }
  return null;
}
class O {
  text = "";
  #t = [];
  /** For each character of the text: its node and the offset in it. */
  #e = [];
  constructor(e) {
    const n = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let o = !1;
    for (let r = n.nextNode(); r; r = n.nextNode()) {
      this.#t.push(r);
      const s = r.textContent ?? "";
      for (let i = 0; i < s.length; i++) {
        if (/\s/.test(s.charAt(i))) {
          if (o) continue;
          o = !0, this.text += " ";
        } else
          o = !1, this.text += s.charAt(i);
        this.#e.push([this.#t.length - 1, i]);
      }
    }
  }
  /** The range of the quote of an anchor. A prefix or a suffix picks one of equal quotes. Null when the text does not hold the quote. */
  range(e) {
    const n = H(e.quote ?? "");
    if (!n) return null;
    let o = null, r = -1;
    for (let l = this.text.indexOf(n); l >= 0; l = this.text.indexOf(n, l + 1)) {
      const u = (e.prefix && this.text.slice(0, l).trimEnd().endsWith(e.prefix) ? 1 : 0) + (e.suffix && this.text.slice(l + n.length).trimStart().startsWith(e.suffix) ? 1 : 0);
      u > r && (o = [l, l + n.length], r = u);
    }
    const s = o && this.#e[o[0]], i = o && this.#e[o[1] - 1];
    if (!s || !i) return null;
    const c = document.createRange();
    return c.setStart(this.#t[s[0]], s[1]), c.setEnd(this.#t[i[0]], i[1] + 1), c;
  }
}
function X(t, e, n) {
  const o = (r, s) => s && C(s) || C(r);
  if (e.point) return e.element ? o(e.element, n?.element) : null;
  if (e.quote) {
    const r = e.element ? o(e.element, n?.element) : null;
    if (r) {
      const s = new O(r).range(e);
      if (s) return s;
    }
    return new O(t).range(e);
  }
  return e.element ? o(e.element, n?.element) : null;
}
function it(t, e, n) {
  const o = t.under ?? [];
  if (t.image || o.length === 0) return e.status === "pending" ? n("same", []) : null;
  const r = o.map((c, l) => {
    const u = e.anchor?.under?.[l], a = u && C(u) || C(c);
    return a ? w(a) : null;
  }), s = r.filter(Boolean).length;
  if (!s) return e.status === "pending" ? n("missing", []) : null;
  if (e.status !== "pending") return null;
  const i = s < o.length || r.some((c, l) => c && o[l]?.text && c.text !== o[l].text);
  return n(i ? "changed" : "same", [], {
    ...t,
    under: r.map((c, l) => c ?? o[l])
  });
}
function ct(t, e, n, o) {
  if (!n || n.status === "missing" || n.check === "layout") return null;
  const r = (f, m, k = e) => ({
    comment_id: "",
    status: f,
    anchor: k,
    ...m.length ? { changes: m } : {}
  }), s = (f, m) => Math.abs(f.x - m.x) > S || Math.abs(f.y - m.y) > S || Math.abs(f.w - m.w) > S || Math.abs(f.h - m.h) > S, i = e.viewport === void 0 || e.viewport.w === o;
  if (e.region) return it(e, n, r);
  const c = X(t, e, n.anchor);
  if (!c) return n.status === "pending" ? r("missing", []) : null;
  if (e.point && c instanceof HTMLImageElement && c.naturalWidth > 0 && c.naturalHeight > 0 && (c.naturalWidth !== e.point.natural.w || c.naturalHeight !== e.point.natural.h))
    return r("missing", []);
  if (!(c instanceof Element)) return n.status === "pending" ? r("same", []) : null;
  const l = { ...e, element: w(c) }, u = e.element?.box, a = !!u && i && s(u, l.element?.box);
  if (n.status !== "pending")
    return u && i ? r(
      a ? "changed" : n.status,
      [...n.changes ?? [], ...a ? ["box"] : []],
      l
    ) : null;
  const h = [
    ...e.element?.text && l.element?.text !== e.element.text ? ["text"] : [],
    ...a ? ["box"] : []
  ];
  return r(h.length ? "changed" : "same", h, l);
}
const lt = `
:host { position: absolute; top: 0; left: 0; width: 100%; z-index: 2147483647; pointer-events: none; }
.pin { position: absolute; right: 4px; width: 24px; height: 24px; box-sizing: border-box; padding: 0; border: 0; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: var(--t-primary, #2f6fe4); color: #fff; box-shadow: 0 0 0 2px var(--t-background, #fff); font: 700 12px/24px var(--t-font-sans, system-ui); text-align: center; cursor: pointer; pointer-events: auto; }
.pin span { display: block; transform: rotate(45deg); }
.pin.addressed { background: var(--t-muted-foreground, #6b7280); }
.pin:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.from { position: absolute; right: 32px; padding: 1px 6px; border-radius: 999px; background: var(--t-panel, #fff); color: var(--t-foreground, #333); box-shadow: 0 0 0 1px var(--t-border, #bbb); font: 11px/16px var(--t-font-sans, system-ui); white-space: nowrap; pointer-events: none; }
/* A thread of an older version that changed has a triangle and a dashed edge; one that a page must still find has a ring. */
.from.changed { border: 1px dashed var(--t-wait, #c98a00); }
.rb { position: absolute; z-index: 1; box-sizing: border-box; border: 2px dashed var(--t-wait, #e9a21a); border-radius: 4px; background: color-mix(in oklch, var(--t-wait, #e9a21a) 12%, transparent); pointer-events: none; }
`, _ = 4;
let v = !1, d = null, M = null, j = [], x = null, P = "", b = null, E = null, N = !1, y = null, B = !1;
function xt(t, e) {
  const n = e ?? {};
  if (t === "comment.mode") mt(n.on === !0);
  else if (t === "comment.pins") ft(Array.isArray(n.pins) ? n.pins : []);
  else if (t === "comment.focus") at(n.comment);
  else if (t === "comment.probe") pt(n);
  else if (t === "comment.region") {
    const o = n.box, r = o && { x: o.x - scrollX, y: o.y - scrollY, w: o.w, h: o.h }, s = r && dt(r.x, r.y), i = s && r ? J(s, r) : null;
    p("comment.under", { under: o ? K(o) : [], ...i ? { image: i } : {} });
  } else t === "comment.snapshot" && (A(null), import("./snapshot-DVyIHXLz.js").then((o) => p("comment.snapshotted", o.domSnapshot(document))));
}
function L(t) {
  if (!t || t === document.documentElement || t === document.body) return null;
  for (let e = t; e && e !== document.body; e = e.parentElement)
    if (e.hasAttribute("data-oid") || getComputedStyle(e).display !== "inline") return e;
  return t;
}
function D(t, e) {
  if (t.region)
    return new DOMRect(t.region.x - scrollX, t.region.y - scrollY, t.region.w, t.region.h);
  if (t.point) {
    const o = X(document, t, e)?.getBoundingClientRect();
    return o?.width ? new DOMRect(o.left + t.point.fx * o.width, o.top + t.point.fy * o.height, 1, 1) : null;
  }
  const n = X(document, t, e);
  return n instanceof Range ? n.getBoundingClientRect() : n?.getBoundingClientRect() ?? null;
}
function at(t) {
  const e = d && [...d.querySelectorAll(".pin")].find((n) => n.dataset.id === t);
  e && (e.focus({ preventScroll: !0 }), e.scrollIntoView({ block: "center" }));
}
function ut(t) {
  const e = t.toString(), n = e.length - e.trimStart().length, o = e.length - e.trimEnd().length, r = e.replace(/\s+/g, " ").trim();
  if (!r) return null;
  const s = (a) => L(a.nodeType === 3 ? a.parentElement : a) ?? document.body, i = s(t.startContainer), c = document.createRange();
  c.selectNodeContents(i), c.setEnd(t.startContainer, t.startOffset - n);
  const l = document.createRange();
  l.selectNodeContents(s(t.endContainer)), l.setStart(t.endContainer, t.endOffset - o);
  const u = (a) => a.toString().replace(/\s+/g, " ");
  return {
    quote: r,
    prefix: u(c).slice(-32),
    suffix: u(l).slice(0, 32),
    element: w(i)
  };
}
function U(t, e, n, o) {
  y || (y = new ot(document)), y.show(t, e, n, o);
}
function dt(t, e) {
  const n = document.elementFromPoint(t, e);
  return n instanceof HTMLImageElement ? n : null;
}
function R(t, e) {
  if (!t.naturalWidth || !t.naturalHeight) return null;
  const n = t.getBoundingClientRect(), o = getComputedStyle(t);
  return tt(
    { x: n.left, y: n.top, w: n.width, h: n.height },
    { w: t.naturalWidth, h: t.naturalHeight },
    o.objectFit,
    o.objectPosition,
    e
  );
}
function G(t) {
  const e = new URL(location.href), n = new URL(t.currentSrc), o = e.pathname.split("/").slice(0, 3).join("/");
  return n.origin === e.origin && n.pathname.startsWith(`${o}/`) ? { path: decodeURIComponent(n.pathname.slice(o.length + 1)) } : { src: t.currentSrc };
}
function J(t, e) {
  if (!t.naturalWidth || !t.naturalHeight) return null;
  const n = t.getBoundingClientRect(), o = getComputedStyle(t), r = et(
    { x: n.left, y: n.top, w: n.width, h: n.height },
    { w: t.naturalWidth, h: t.naturalHeight },
    o.objectFit,
    o.objectPosition,
    e
  );
  return r ? {
    ...G(t),
    natural: { w: t.naturalWidth, h: t.naturalHeight },
    box: { x: r.x, y: r.y, w: r.w, h: r.h }
  } : null;
}
function V(t, e) {
  const n = R(t, e);
  return n ? { point: { ...n, ...G(t) }, element: w(t) } : null;
}
const Z = () => !!document.querySelector('script:not([src^="/_t/"])') || [...document.body.getElementsByTagName("*")].some(
  (t) => t.localName.startsWith("t-") && !t.hasAttribute("data-comment-ui")
);
function K(t) {
  const e = t.x - scrollX, n = t.y - scrollY, o = (s) => {
    const i = s.getBoundingClientRect();
    return i.width > 0 && i.height > 0 && i.left >= e && i.top >= n && i.right <= e + t.w && i.bottom <= n + t.h;
  }, r = [];
  for (const s of document.body.querySelectorAll("*"))
    if (!(s.closest("[data-comment-ui]") || !o(s) || s.parentElement && o(s.parentElement)) && (r.push(w(s)), r.length === 8))
      break;
  return r;
}
function ht(t, e) {
  const n = e ? J(e, { x: t.x - scrollX, y: t.y - scrollY, w: t.w, h: t.h }) : null;
  return {
    region: { x: t.x, y: t.y, w: t.w, h: t.h },
    ...n ? { image: n } : {},
    under: K(t)
  };
}
function A(t) {
  const e = v ? L(t) : null;
  x?.el !== e && (x && (x.el.style.outline = x.outline, x.el.style.outlineOffset = x.offset, x = null), e && (x = { el: e, outline: e.style.outline, offset: e.style.outlineOffset }, e.style.outline = "2px dashed Highlight", e.style.outlineOffset = "2px"));
}
function Q(t, e) {
  const n = t.createElement("div");
  return n.className = "rb", n.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px`, n;
}
function W() {
  if (!d) return;
  const t = d.host.ownerDocument, e = [], n = /* @__PURE__ */ new Map();
  j.forEach((o, r) => {
    const s = o.match?.status;
    if (o.state === "resolved" || s === "missing") return;
    const i = D(o.anchor, o.match?.anchor);
    if (!i || i.width === 0 && i.height === 0) return;
    const c = o.num ?? r + 1, l = s === "changed", u = o.match && o.match.version !== o.n ? `from v${o.n}` : "", a = t.createElement("button");
    a.type = "button", a.className = `pin ${o.state}`, a.dataset.id = o.id, a.setAttribute(
      "aria-label",
      `Comment ${c}, ${o.state}${l ? ", changed" : ""}${u ? `, ${u}` : ""}`
    );
    const h = Math.round(i.top + scrollY), f = n.get(h) ?? 0;
    n.set(h, f + 1);
    const m = h - 29 + f * 26;
    if (a.style.top = `${m}px`, o.anchor.region) {
      a.style.left = `${Math.round(i.right + scrollX)}px`, a.style.right = "auto";
      const g = Q(t, o.anchor.region);
      a.addEventListener("focus", () => d?.append(g)), a.addEventListener("blur", () => g.remove());
    }
    if (u) {
      const g = t.createElement("span");
      g.className = `from${l ? " changed" : ""}`, g.textContent = `${l ? "▲ " : s === "pending" ? "○ " : ""}${u}`, g.style.top = `${m + 4}px`, e.push(g);
    }
    const k = t.createElement("span");
    k.textContent = o.state === "addressed" ? "✓" : String(c), a.append(k), a.addEventListener("click", (g) => {
      g.stopPropagation(), p("comment.focus", { comment: o.id });
    }), e.push(a);
  }), d.replaceChildren(...M ? [M] : [], ...e);
}
function ft(t) {
  j = t, W();
  const e = {}, n = [];
  for (const o of t) {
    const r = D(o.anchor, o.match?.anchor);
    r && (e[o.id] = { x: r.left, y: r.top + scrollY, w: r.width, h: r.height });
    const s = ct(document, o.anchor, o.match, innerWidth);
    s && n.push({ ...s, comment_id: o.id });
  }
  p("comment.boxes", { boxes: e }), n.length > 0 && !B && (B = !0, p("comment.anchored", { reports: n }));
}
function mt(t) {
  v = t, A(null);
  const e = document.documentElement.style;
  if (t) {
    if (P = e.cursor, e.cursor = "crosshair", !d) {
      const n = document.createElement("t-comment-pins");
      n.setAttribute("data-comment-ui", ""), document.body.append(n);
      const o = n.attachShadow({ mode: "open" });
      M = document.createElement("style"), M.textContent = lt, o.append(M), d = o;
    }
    W();
    return;
  }
  e.cursor = P, y?.hide(), E?.remove(), E = null, d?.host.remove(), d = null;
}
function pt(t) {
  const e = { x: Number(t.x), y: Number(t.y) }, n = document.elementFromPoint(e.x, e.y), o = L(n), r = n instanceof HTMLImageElement ? n : null, s = r ? R(r, e) : null;
  if (s ? U(r, e, s, Number(t.zoom) || 1) : y?.hide(), t.pick !== !0) {
    p("comment.hit", { box: o ? w(o).box : void 0 });
    return;
  }
  const i = r && V(r, e) || (o ? { element: w(o) } : null);
  i && p("comment.pick", { anchor: i });
}
addEventListener(
  "pointerdown",
  (t) => {
    v && t.target instanceof Element && (b = { at: [t.clientX, t.clientY], on: t.target }, N = !1);
  },
  !0
);
addEventListener(
  "pointermove",
  (t) => {
    if (!v || !d) return;
    const e = t.target instanceof HTMLImageElement ? t.target : null, n = e ? R(e, t) : null;
    if (n ? U(e, t, n, 1) : y?.hide(), !b || !E && Math.hypot(t.clientX - b.at[0], t.clientY - b.at[1]) < _)
      return;
    const [o, r] = b.at;
    E ??= d.appendChild(Q(document, { x: 0, y: 0, w: 0, h: 0 })), E.style.cssText = `left:${Math.min(o, t.clientX) + scrollX}px;top:${Math.min(r, t.clientY) + scrollY}px;width:${Math.abs(t.clientX - o)}px;height:${Math.abs(t.clientY - r)}px`;
  },
  !0
);
addEventListener(
  "pointerup",
  (t) => {
    if (!v || !b) return;
    const e = b;
    b = null, E?.remove(), E = null;
    const n = Math.hypot(t.clientX - e.at[0], t.clientY - e.at[1]) >= _, o = n ? getSelection() : null, r = o?.rangeCount && !o.isCollapsed ? ut(o.getRangeAt(0)) : null;
    if (!n && !r) return;
    N = !0;
    const s = { w: innerWidth, h: innerHeight }, i = e.on instanceof HTMLImageElement ? e.on : null, c = {
      x: Math.round(Math.min(e.at[0], t.clientX) + scrollX),
      y: Math.round(Math.min(e.at[1], t.clientY) + scrollY),
      w: Math.round(Math.abs(t.clientX - e.at[0])),
      h: Math.round(Math.abs(t.clientY - e.at[1]))
    }, l = r ? { ...r, viewport: s } : ht(c, i);
    p("comment.pick", { anchor: l, live: Z() });
  },
  !0
);
addEventListener(
  "click",
  (t) => {
    const e = d?.host;
    if (!v || e && t.composedPath().includes(e)) return;
    if (t.stopImmediatePropagation(), t.preventDefault(), N) {
      N = !1;
      return;
    }
    const n = t.target instanceof Element ? t.target : null, o = L(n);
    if (!o) return;
    const r = n instanceof HTMLImageElement ? n : null, s = r && V(r, t) || { element: w(o) };
    p("comment.pick", {
      anchor: { ...s, viewport: { w: innerWidth, h: innerHeight } },
      live: Z()
    });
  },
  !0
);
addEventListener(
  "pointerover",
  (t) => {
    v && A(t.target instanceof Element ? t.target : null);
  },
  !0
);
addEventListener(
  "pointerout",
  () => {
    A(null), y?.hide();
  },
  !0
);
addEventListener("keydown", (t) => {
  v && t.key === "Escape" && (t.preventDefault(), y?.hide(), p("comment.key", { key: "Escape" }));
});
addEventListener("resize", W);
export {
  xt as onComment
};
