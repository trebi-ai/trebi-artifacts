import { p as d } from "./sync-CKKnMGJS.js";
const N = `
:host { position: absolute; top: 0; left: 0; width: 100%; z-index: 2147483647; pointer-events: none; }
.pin { position: absolute; right: 4px; width: 24px; height: 24px; box-sizing: border-box; padding: 0; border: 0; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: var(--t-primary, #2f6fe4); color: #fff; box-shadow: 0 0 0 2px var(--t-background, #fff); font: 700 12px/24px var(--t-font-sans, system-ui); text-align: center; cursor: pointer; pointer-events: auto; }
.pin span { display: block; transform: rotate(45deg); }
.pin.addressed { background: var(--t-muted-foreground, #6b7280); }
.pin:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
`;
let f = !1, c = null, g = null, k = [], s = null, C = "", h = null, b = !1;
function R(t, e) {
  const n = e ?? {};
  t === "comment.mode" ? $(n.on === !0) : t === "comment.pins" ? q(Array.isArray(n.pins) ? n.pins : []) : t === "comment.probe" && A(n);
}
function x(t) {
  if (!t || t === document.documentElement || t === document.body) return null;
  for (let e = t; e && e !== document.body; e = e.parentElement)
    if (e.hasAttribute("data-oid") || getComputedStyle(e).display !== "inline") return e;
  return t;
}
function y(t) {
  const e = t.getBoundingClientRect(), n = t.getAttribute("data-oid"), o = [];
  for (let r = t; r && r !== document.body; r = r.parentElement) {
    const i = r.parentElement ? [...r.parentElement.children].filter((l) => l.localName === r.localName) : [r];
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
function w(t, e) {
  if (e.oid) return t.querySelector(`[data-oid="${CSS.escape(e.oid)}"]`);
  if (e.id) return t.getElementById(e.id);
  try {
    return e.path ? t.querySelector(e.path.replace(/\[(\d+)\]/g, ":nth-of-type($1)")) : null;
  } catch {
    return null;
  }
}
function O(t) {
  const e = t.element && w(document, t.element) || document.body, n = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  for (let o = n.nextNode(); o; o = n.nextNode())
    if ((o.textContent ?? "").includes(t.quote ?? "")) return o;
  return null;
}
function S(t) {
  if (t.element) return w(document, t.element)?.getBoundingClientRect() ?? null;
  const e = t.quote ? O(t) : null;
  if (!e) return null;
  const n = document.createRange();
  return n.setStart(e, (e.textContent ?? "").indexOf(t.quote ?? "")), n.setEnd(e, n.startOffset + (t.quote?.length ?? 0)), n.getBoundingClientRect();
}
function L(t) {
  const e = t.toString(), n = e.length - e.trimStart().length, o = e.length - e.trimEnd().length, r = e.replace(/\s+/g, " ").trim();
  if (!r) return null;
  const i = (a) => x(a.nodeType === 3 ? a.parentElement : a) ?? document.body, l = i(t.startContainer), u = document.createRange();
  u.selectNodeContents(l), u.setEnd(t.startContainer, t.startOffset - n);
  const m = document.createRange();
  m.selectNodeContents(i(t.endContainer)), m.setStart(t.endContainer, t.endOffset - o);
  const p = (a) => a.toString().replace(/\s+/g, " ");
  return {
    quote: r,
    prefix: p(u).slice(-32),
    suffix: p(m).slice(0, 32),
    element: y(l)
  };
}
function E(t) {
  const e = f ? x(t) : null;
  s?.el !== e && (s && (s.el.style.outline = s.outline, s.el.style.outlineOffset = s.offset, s = null), e && (s = { el: e, outline: e.style.outline, offset: e.style.outlineOffset }, e.style.outline = "2px dashed Highlight", e.style.outlineOffset = "2px"));
}
function v() {
  if (!c) return;
  const t = c.host.ownerDocument, e = [], n = /* @__PURE__ */ new Map();
  k.forEach((o, r) => {
    const i = o.state === "resolved" ? null : S(o.anchor);
    if (!i || i.width === 0 && i.height === 0) return;
    const l = t.createElement("button");
    l.type = "button", l.className = `pin ${o.state}`, l.dataset.id = o.id, l.setAttribute("aria-label", `Comment ${r + 1}, ${o.state}`);
    const u = Math.round(i.top + scrollY), m = n.get(u) ?? 0;
    n.set(u, m + 1), l.style.top = `${u - 29 + m * 26}px`;
    const p = t.createElement("span");
    p.textContent = o.state === "addressed" ? "✓" : String(r + 1), l.append(p), l.addEventListener("click", (a) => {
      a.stopPropagation(), d("comment.focus", { comment: o.id });
    }), e.push(l);
  }), c.replaceChildren(...g ? [g] : [], ...e);
}
function q(t) {
  k = t, v();
  const e = {};
  for (const n of t) {
    const o = S(n.anchor);
    o && (e[n.id] = { x: o.left, y: o.top + scrollY, w: o.width, h: o.height });
  }
  d("comment.boxes", { boxes: e });
}
function $(t) {
  f = t, E(null);
  const e = document.documentElement.style;
  if (t) {
    if (C = e.cursor, e.cursor = "crosshair", !c) {
      const n = document.createElement("t-comment-pins");
      document.body.append(n);
      const o = n.attachShadow({ mode: "open" });
      g = document.createElement("style"), g.textContent = N, o.append(g), c = o;
    }
    v();
    return;
  }
  e.cursor = C, c?.host.remove(), c = null;
}
function A(t) {
  const e = x(document.elementFromPoint(Number(t.x), Number(t.y)));
  t.pick === !0 ? e && d("comment.pick", { anchor: { element: y(e) } }) : d("comment.hit", { box: e ? y(e).box : void 0 });
}
addEventListener(
  "pointerdown",
  (t) => {
    f && (h = [t.clientX, t.clientY], b = !1);
  },
  !0
);
addEventListener(
  "pointerup",
  (t) => {
    if (!f || !h) return;
    const e = Math.hypot(t.clientX - h[0], t.clientY - h[1]) >= 4;
    h = null;
    const n = e ? getSelection() : null;
    if (!n?.rangeCount || n.isCollapsed) return;
    const o = L(n.getRangeAt(0));
    o && (b = !0, d("comment.pick", { anchor: o }));
  },
  !0
);
addEventListener(
  "click",
  (t) => {
    const e = c?.host;
    if (!f || e && t.composedPath().includes(e)) return;
    if (t.stopImmediatePropagation(), t.preventDefault(), b) {
      b = !1;
      return;
    }
    const n = x(t.target instanceof Element ? t.target : null);
    n && d("comment.pick", { anchor: { element: y(n) } });
  },
  !0
);
addEventListener(
  "pointerover",
  (t) => {
    f && E(t.target instanceof Element ? t.target : null);
  },
  !0
);
addEventListener("pointerout", () => E(null), !0);
addEventListener("keydown", (t) => {
  f && t.key === "Escape" && (t.preventDefault(), d("comment.key", { key: "Escape" }));
});
addEventListener("resize", v);
export {
  w as find,
  y as locate,
  R as onComment
};
