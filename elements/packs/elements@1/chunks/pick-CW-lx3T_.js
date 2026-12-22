import { p as h } from "./sync-B095m8Xu.js";
function X(t, e, n, o) {
  const r = Math.min(t.w / e.w, t.h / e.h), i = {
    fill: 0,
    contain: r,
    "scale-down": Math.min(r, 1),
    cover: Math.max(t.w / e.w, t.h / e.h),
    none: 1
  }[n], s = i > 0 ? e.w * i : t.w, c = i > 0 ? e.h * i : t.h, [l, u = "50%"] = o.split(/\s+/), a = (b, I) => b.endsWith("px") ? Number.parseFloat(b) : I * (Number.parseFloat(b) / 100);
  return { x: t.x + a(l ?? "50%", t.w - s), y: t.y + a(u, t.h - c), w: s, h: c };
}
function F(t, e, n, o, r) {
  const i = X(t, e, n, o), s = r.x - i.x, c = r.y - i.y;
  if (s < 0 || c < 0 || s >= i.w || c >= i.h) return null;
  const l = Math.min(e.w - 1, Math.floor(s / i.w * e.w)), u = Math.min(e.h - 1, Math.floor(c / i.h * e.h));
  return { natural: e, x: l, y: u, fx: l / e.w, fy: u / e.h };
}
function j(t, e, n, o, r) {
  const i = X(t, e, n, o), s = Math.max(0, Math.floor((r.x - i.x) / i.w * e.w)), c = Math.max(0, Math.floor((r.y - i.y) / i.h * e.h)), l = Math.min(e.w, Math.ceil((r.x + r.w - i.x) / i.w * e.w)), u = Math.min(e.h, Math.ceil((r.y + r.h - i.y) / i.h * e.h));
  return l > s && u > c ? { x: s, y: c, w: l - s, h: u - c } : null;
}
const v = 96, N = 12, $ = 8, D = `
:host { position: fixed; z-index: 2147483647; display: none; box-sizing: border-box; border: 2px solid var(--t-foreground, #000); border-radius: 50%; background-repeat: no-repeat; background-color: var(--t-background, #fff); image-rendering: pixelated; pointer-events: none; transform: translate(-50%, -50%); }
:host > i { position: absolute; background: var(--t-foreground, #000); box-shadow: 0 0 0 1px var(--t-background, #fff); }
.v { left: 50%; top: 0; width: 1px; height: 100%; }
.h { top: 50%; left: 0; height: 1px; width: 100%; }
output { position: absolute; left: 50%; top: calc(100% + 4px * var(--k)); transform: translateX(-50%); padding: calc(1px * var(--k)) calc(7px * var(--k)); border-radius: 999px; background: var(--t-foreground, #000); color: var(--t-background, #fff); font: 600 calc(11px * var(--k)) / 1.4 var(--t-font-sans, system-ui); white-space: nowrap; }
`;
class U {
  #t;
  #e;
  constructor(e) {
    const n = e.createElement("t-comment-loupe");
    n.setAttribute("data-comment-ui", ""), n.setAttribute("aria-hidden", "true");
    const o = n.attachShadow({ mode: "open" });
    o.innerHTML = `<style>${D}</style><i class="v"></i><i class="h"></i><output></output>`, e.documentElement.append(n), this.#t = n, this.#e = o.querySelector("output");
  }
  /** Shows the picture around the pixel px. `at` is the pointer, in the coordinates of the viewport. `zoom` is the scale of the frame on the screen: the loupe keeps its size in screen pixels. */
  show(e, n, o, r) {
    const i = 1 / r, s = v * i, c = s / 2 + 4 * i, l = Math.max(c, Math.min(innerWidth - c, n.x + (v / 2 + N) * i)), u = Math.max(c, Math.min(innerHeight - c, n.y - (v / 2 + N) * i)), a = (b) => (v / 2 - (b + 0.5) * $) * i;
    this.#t.style.cssText = `display:block;width:${s}px;height:${s}px;left:${l}px;top:${u}px;--k:${i};background-image:url(${JSON.stringify(e.currentSrc)});background-size:${o.natural.w * $ * i}px ${o.natural.h * $ * i}px;background-position:${a(o.x)}px ${a(o.y)}px`, this.#e.textContent = `${o.x}, ${o.y} px`;
  }
  hide() {
    this.#t.style.display = "none";
  }
}
const _ = `
:host { position: absolute; top: 0; left: 0; width: 100%; z-index: 2147483647; pointer-events: none; }
.pin { position: absolute; right: 4px; width: 24px; height: 24px; box-sizing: border-box; padding: 0; border: 0; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: var(--t-primary, #2f6fe4); color: #fff; box-shadow: 0 0 0 2px var(--t-background, #fff); font: 700 12px/24px var(--t-font-sans, system-ui); text-align: center; cursor: pointer; pointer-events: auto; }
.pin span { display: block; transform: rotate(45deg); }
.pin.addressed { background: var(--t-muted-foreground, #6b7280); }
.pin:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.rb { position: absolute; z-index: 1; box-sizing: border-box; border: 2px dashed var(--t-wait, #e9a21a); border-radius: 4px; background: color-mix(in oklch, var(--t-wait, #e9a21a) 12%, transparent); pointer-events: none; }
`, Y = 4;
let x = !1, d = null, w = null, R = [], p = null, A = "", m = null, g = null, M = !1, f = null;
function nt(t, e) {
  const n = e ?? {};
  if (t === "comment.mode") V(n.on === !0);
  else if (t === "comment.pins") Q(Array.isArray(n.pins) ? n.pins : []);
  else if (t === "comment.probe") tt(n);
  else if (t === "comment.region") {
    const o = n.box, r = o && { x: o.x - scrollX, y: o.y - scrollY, w: o.w, h: o.h }, i = r && Z(r.x, r.y), s = i && r ? W(i, r) : null;
    h("comment.under", { under: o ? P(o) : [], ...s ? { image: s } : {} });
  } else t === "comment.snapshot" && (k(null), import("./snapshot-DVyIHXLz.js").then((o) => h("comment.snapshotted", o.domSnapshot(document))));
}
function E(t) {
  if (!t || t === document.documentElement || t === document.body) return null;
  for (let e = t; e && e !== document.body; e = e.parentElement)
    if (e.hasAttribute("data-oid") || getComputedStyle(e).display !== "inline") return e;
  return t;
}
function y(t) {
  const e = t.getBoundingClientRect(), n = t.getAttribute("data-oid"), o = [];
  for (let r = t; r && r !== document.body; r = r.parentElement) {
    const i = r.parentElement ? [...r.parentElement.children].filter((s) => s.localName === r.localName) : [r];
    o.unshift(i.length > 1 ? `${r.localName}[${i.indexOf(r) + 1}]` : r.localName);
  }
  return {
    ...n ? { oid: n } : {},
    ...t.id ? { id: t.id } : {},
    path: ["body", ...o].join("/"),
    tag: t.localName,
    text: (t.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
    box: {
      x: Math.round(e.left + scrollX),
      y: Math.round(e.top + scrollY),
      w: Math.round(e.width),
      h: Math.round(e.height)
    }
  };
}
function C(t, e) {
  if (e.oid) return t.querySelector(`[data-oid="${CSS.escape(e.oid)}"]`);
  if (e.id) return t.getElementById(e.id);
  try {
    return e.path ? t.querySelector(e.path.replace(/\[(\d+)\]/g, ":nth-of-type($1)").replaceAll("/", " > ")) : null;
  } catch {
    return null;
  }
}
function G(t) {
  const e = t.element && C(document, t.element) || document.body, n = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  for (let o = n.nextNode(); o; o = n.nextNode())
    if ((o.textContent ?? "").includes(t.quote ?? "")) return o;
  return null;
}
function T(t) {
  if (t.region)
    return new DOMRect(t.region.x - scrollX, t.region.y - scrollY, t.region.w, t.region.h);
  if (t.point) {
    const o = t.element && C(document, t.element)?.getBoundingClientRect();
    return o?.width ? new DOMRect(o.left + t.point.fx * o.width, o.top + t.point.fy * o.height, 1, 1) : null;
  }
  if (t.element) return C(document, t.element)?.getBoundingClientRect() ?? null;
  const e = t.quote ? G(t) : null;
  if (!e) return null;
  const n = document.createRange();
  return n.setStart(e, (e.textContent ?? "").indexOf(t.quote ?? "")), n.setEnd(e, n.startOffset + (t.quote?.length ?? 0)), n.getBoundingClientRect();
}
function J(t) {
  const e = t.toString(), n = e.length - e.trimStart().length, o = e.length - e.trimEnd().length, r = e.replace(/\s+/g, " ").trim();
  if (!r) return null;
  const i = (a) => E(a.nodeType === 3 ? a.parentElement : a) ?? document.body, s = i(t.startContainer), c = document.createRange();
  c.selectNodeContents(s), c.setEnd(t.startContainer, t.startOffset - n);
  const l = document.createRange();
  l.selectNodeContents(i(t.endContainer)), l.setStart(t.endContainer, t.endOffset - o);
  const u = (a) => a.toString().replace(/\s+/g, " ");
  return {
    quote: r,
    prefix: u(c).slice(-32),
    suffix: u(l).slice(0, 32),
    element: y(s)
  };
}
function H(t, e, n, o) {
  f || (f = new U(document)), f.show(t, e, n, o);
}
function Z(t, e) {
  const n = document.elementFromPoint(t, e);
  return n instanceof HTMLImageElement ? n : null;
}
function S(t, e) {
  if (!t.naturalWidth || !t.naturalHeight) return null;
  const n = t.getBoundingClientRect(), o = getComputedStyle(t);
  return F(
    { x: n.left, y: n.top, w: n.width, h: n.height },
    { w: t.naturalWidth, h: t.naturalHeight },
    o.objectFit,
    o.objectPosition,
    e
  );
}
function O(t) {
  const e = new URL(location.href), n = new URL(t.currentSrc), o = e.pathname.split("/").slice(0, 3).join("/");
  return n.origin === e.origin && n.pathname.startsWith(`${o}/`) ? { path: decodeURIComponent(n.pathname.slice(o.length + 1)) } : { src: t.currentSrc };
}
function W(t, e) {
  if (!t.naturalWidth || !t.naturalHeight) return null;
  const n = t.getBoundingClientRect(), o = getComputedStyle(t), r = j(
    { x: n.left, y: n.top, w: n.width, h: n.height },
    { w: t.naturalWidth, h: t.naturalHeight },
    o.objectFit,
    o.objectPosition,
    e
  );
  return r ? {
    ...O(t),
    natural: { w: t.naturalWidth, h: t.naturalHeight },
    box: { x: r.x, y: r.y, w: r.w, h: r.h }
  } : null;
}
function q(t, e) {
  const n = S(t, e);
  return n ? { point: { ...n, ...O(t) }, element: y(t) } : null;
}
const B = () => !!document.querySelector('script:not([src^="/_t/"])') || [...document.body.getElementsByTagName("*")].some(
  (t) => t.localName.startsWith("t-") && !t.hasAttribute("data-comment-ui")
);
function P(t) {
  const e = t.x - scrollX, n = t.y - scrollY, o = (i) => {
    const s = i.getBoundingClientRect();
    return s.width > 0 && s.height > 0 && s.left >= e && s.top >= n && s.right <= e + t.w && s.bottom <= n + t.h;
  }, r = [];
  for (const i of document.body.querySelectorAll("*"))
    if (!(i.closest("[data-comment-ui]") || !o(i) || i.parentElement && o(i.parentElement)) && (r.push(y(i)), r.length === 8))
      break;
  return r;
}
function K(t, e) {
  const n = e ? W(e, { x: t.x - scrollX, y: t.y - scrollY, w: t.w, h: t.h }) : null;
  return {
    region: { x: t.x, y: t.y, w: t.w, h: t.h },
    ...n ? { image: n } : {},
    under: P(t)
  };
}
function k(t) {
  const e = x ? E(t) : null;
  p?.el !== e && (p && (p.el.style.outline = p.outline, p.el.style.outlineOffset = p.offset, p = null), e && (p = { el: e, outline: e.style.outline, offset: e.style.outlineOffset }, e.style.outline = "2px dashed Highlight", e.style.outlineOffset = "2px"));
}
function z(t, e) {
  const n = t.createElement("div");
  return n.className = "rb", n.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px`, n;
}
function L() {
  if (!d) return;
  const t = d.host.ownerDocument, e = [], n = /* @__PURE__ */ new Map();
  R.forEach((o, r) => {
    const i = o.state === "resolved" ? null : T(o.anchor);
    if (!i || i.width === 0 && i.height === 0) return;
    const s = t.createElement("button");
    s.type = "button", s.className = `pin ${o.state}`, s.dataset.id = o.id, s.setAttribute("aria-label", `Comment ${r + 1}, ${o.state}`);
    const c = Math.round(i.top + scrollY), l = n.get(c) ?? 0;
    if (n.set(c, l + 1), s.style.top = `${c - 29 + l * 26}px`, o.anchor.region) {
      s.style.left = `${Math.round(i.right + scrollX)}px`, s.style.right = "auto";
      const a = z(t, o.anchor.region);
      s.addEventListener("focus", () => d?.append(a)), s.addEventListener("blur", () => a.remove());
    }
    const u = t.createElement("span");
    u.textContent = o.state === "addressed" ? "✓" : String(r + 1), s.append(u), s.addEventListener("click", (a) => {
      a.stopPropagation(), h("comment.focus", { comment: o.id });
    }), e.push(s);
  }), d.replaceChildren(...w ? [w] : [], ...e);
}
function Q(t) {
  R = t, L();
  const e = {};
  for (const n of t) {
    const o = T(n.anchor);
    o && (e[n.id] = { x: o.left, y: o.top + scrollY, w: o.width, h: o.height });
  }
  h("comment.boxes", { boxes: e });
}
function V(t) {
  x = t, k(null);
  const e = document.documentElement.style;
  if (t) {
    if (A = e.cursor, e.cursor = "crosshair", !d) {
      const n = document.createElement("t-comment-pins");
      n.setAttribute("data-comment-ui", ""), document.body.append(n);
      const o = n.attachShadow({ mode: "open" });
      w = document.createElement("style"), w.textContent = _, o.append(w), d = o;
    }
    L();
    return;
  }
  e.cursor = A, f?.hide(), g?.remove(), g = null, d?.host.remove(), d = null;
}
function tt(t) {
  const e = { x: Number(t.x), y: Number(t.y) }, n = document.elementFromPoint(e.x, e.y), o = E(n), r = n instanceof HTMLImageElement ? n : null, i = r ? S(r, e) : null;
  if (i ? H(r, e, i, Number(t.zoom) || 1) : f?.hide(), t.pick !== !0) {
    h("comment.hit", { box: o ? y(o).box : void 0 });
    return;
  }
  const s = r && q(r, e) || (o ? { element: y(o) } : null);
  s && h("comment.pick", { anchor: s });
}
addEventListener(
  "pointerdown",
  (t) => {
    x && t.target instanceof Element && (m = { at: [t.clientX, t.clientY], on: t.target }, M = !1);
  },
  !0
);
addEventListener(
  "pointermove",
  (t) => {
    if (!x || !d) return;
    const e = t.target instanceof HTMLImageElement ? t.target : null, n = e ? S(e, t) : null;
    if (n ? H(e, t, n, 1) : f?.hide(), !m || !g && Math.hypot(t.clientX - m.at[0], t.clientY - m.at[1]) < Y)
      return;
    const [o, r] = m.at;
    g ??= d.appendChild(z(document, { x: 0, y: 0, w: 0, h: 0 })), g.style.cssText = `left:${Math.min(o, t.clientX) + scrollX}px;top:${Math.min(r, t.clientY) + scrollY}px;width:${Math.abs(t.clientX - o)}px;height:${Math.abs(t.clientY - r)}px`;
  },
  !0
);
addEventListener(
  "pointerup",
  (t) => {
    if (!x || !m) return;
    const e = m;
    m = null, g?.remove(), g = null;
    const n = Math.hypot(t.clientX - e.at[0], t.clientY - e.at[1]) >= Y, o = n ? getSelection() : null, r = o?.rangeCount && !o.isCollapsed ? J(o.getRangeAt(0)) : null;
    if (!n && !r) return;
    M = !0;
    const i = { w: innerWidth, h: innerHeight }, s = e.on instanceof HTMLImageElement ? e.on : null, c = {
      x: Math.round(Math.min(e.at[0], t.clientX) + scrollX),
      y: Math.round(Math.min(e.at[1], t.clientY) + scrollY),
      w: Math.round(Math.abs(t.clientX - e.at[0])),
      h: Math.round(Math.abs(t.clientY - e.at[1]))
    }, l = r ? { ...r, viewport: i } : K(c, s);
    h("comment.pick", { anchor: l, live: B() });
  },
  !0
);
addEventListener(
  "click",
  (t) => {
    const e = d?.host;
    if (!x || e && t.composedPath().includes(e)) return;
    if (t.stopImmediatePropagation(), t.preventDefault(), M) {
      M = !1;
      return;
    }
    const n = t.target instanceof Element ? t.target : null, o = E(n);
    if (!o) return;
    const r = n instanceof HTMLImageElement ? n : null, i = r && q(r, t) || { element: y(o) };
    h("comment.pick", {
      anchor: { ...i, viewport: { w: innerWidth, h: innerHeight } },
      live: B()
    });
  },
  !0
);
addEventListener(
  "pointerover",
  (t) => {
    x && k(t.target instanceof Element ? t.target : null);
  },
  !0
);
addEventListener(
  "pointerout",
  () => {
    k(null), f?.hide();
  },
  !0
);
addEventListener("keydown", (t) => {
  x && t.key === "Escape" && (t.preventDefault(), f?.hide(), h("comment.key", { key: "Escape" }));
});
addEventListener("resize", L);
export {
  C as find,
  y as locate,
  nt as onComment
};
