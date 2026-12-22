import { a as b } from "./canvas-BJzNzsno.js";
const w = 15e3;
async function k(c, s) {
  const n = document.documentElement;
  n.setAttribute("data-print-wait", "");
  let e = null;
  try {
    const o = await fetch(new URL("canvas.json", s));
    o.ok && (e = await o.json());
  } catch {
  }
  if (!e) {
    n.setAttribute("data-print-ready", "");
    return;
  }
  const d = b(e), r = document.createElement("style");
  r.textContent = y(e, d);
  const p = document.createDocumentFragment();
  p.append(r);
  const f = [];
  for (const [o, a] of d.entries()) {
    const i = e.boards[a], u = document.createElement("div");
    u.className = `pg p${o}`;
    const t = document.createElement("iframe");
    t.setAttribute("sandbox", "allow-scripts"), t.setAttribute("referrerpolicy", "no-referrer"), t.title = i.title || a, t.width = String(i.w), t.height = String(i.h), t.src = v(s, a), u.append(t), p.append(u), f.push(t);
  }
  c.replaceChildren(p);
  const l = new Set(f);
  let g = !1;
  const m = () => {
    g || (g = !0, window.removeEventListener("message", h), n.setAttribute("data-print-ready", ""));
  }, h = (o) => {
    const a = o.data;
    if (!(a?.v !== "trebi-artifact/1" || a.type !== "event" || a.name !== "page.ready")) {
      for (const i of l)
        if (o.source === i.contentWindow) {
          l.delete(i);
          break;
        }
      l.size === 0 && m();
    }
  };
  window.addEventListener("message", h), setTimeout(m, w), f.length === 0 && m();
}
function y(c, s) {
  const n = [];
  for (const [e, d] of s.entries()) {
    const r = c.boards[d];
    n.push(`@page b${e} { size: ${r.w}px ${r.h}px; margin: 0 }`), n.push(`.p${e} { page: b${e}; width: ${r.w}px; height: ${r.h}px; overflow: hidden }`);
  }
  return `html,body{margin:0;background:#fff}.pg{break-after:page}.pg:last-child{break-after:auto}.pg iframe{border:0;display:block;background:#fff}${n.join("")}`;
}
function v(c, s) {
  return new URL(s.split("/").map(encodeURIComponent).join("/"), c).href;
}
export {
  k as printCanvas
};
