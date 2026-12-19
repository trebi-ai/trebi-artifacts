import { p as b, n as g } from "./canvas-Dk1bOw3J.js";
const k = `
.nt.sk { padding: 12px 16px; border-radius: 4px; background: var(--t-accent); color: var(--t-foreground); }
.nt.se { padding: 8px 12px; border: 2px dashed var(--t-border-strong); border-radius: 6px; }
.nt.sh { box-sizing: border-box; border: 2px solid var(--t-border-strong); }
.nt.sh.ov { border-radius: 50%; }
.nt.im { display: block; object-fit: contain; }
.nt.lk { display: flex; flex-direction: column; gap: 4px; padding: 10px 14px; box-sizing: border-box; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: 6px; color: var(--t-foreground); pointer-events: auto; cursor: pointer; }
.nt.lk:hover { border-color: var(--t-primary); }
.nt.lk:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 2px; }
.nt.lk small { color: var(--t-muted-foreground); font-size: 0.55em; }
.zc select { font: inherit; color: var(--t-foreground); background: var(--t-panel); border: 0; border-radius: 4px; padding: 2px 4px; max-width: 12em; cursor: pointer; }
.zc select:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
`, v = {
  none: "sk",
  section: "se",
  rect: "sh",
  oval: "sh ov",
  image: "im",
  link: "lk"
};
function y(r) {
  try {
    return new URL(r).host;
  } catch {
    return r;
  }
}
function m(r) {
  return r && /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]+)$/i.test(r) ? r : void 0;
}
function z(r, t, d) {
  const o = t.kind ?? "note", s = o === "rect" || o === "oval", n = o === "image", a = o === "link";
  if (n && !t.src || !n && !s && !a && typeof t.text != "string") return null;
  const e = n ? r.createElement("img") : r.createElement("div");
  e.className = `nt ${v[o] ?? ""}`, b(e, t.x, t.y);
  const l = g(t);
  (s || n || a || o === "none" || o === "section") && (e.style.width = `${l.w}px`, e.style.height = `${l.h}px`), t.maxW && t.maxW > 0 && (e.style.maxWidth = `${t.maxW}px`), t.maxH && t.maxH > 0 && (e.style.maxHeight = `${t.maxH}px`), t.size && t.size > 0 && (e.style.fontSize = `${t.size}px`), t.bold && (e.style.fontWeight = "600"), t.italic && (e.style.fontStyle = "italic");
  const i = m(t.color);
  i && (e.style.color = i);
  const f = m(t.fill);
  if (f && (e.style.background = f), s && i && (e.style.borderColor = i), n) {
    const c = e;
    c.src = d.file(t.src ?? "").href, c.alt = t.text ?? "", c.loading = "lazy";
  } else if (a) {
    const c = r.createElement("span");
    c.textContent = t.text ?? "";
    const x = r.createElement("small");
    x.textContent = y(t.href ?? ""), e.append(c, x), e.setAttribute("role", "link"), e.tabIndex = 0;
    const u = () => d.open(t.href ?? "");
    e.addEventListener("click", u), e.addEventListener("keydown", (p) => {
      p.key !== "Enter" && p.key !== " " || (p.preventDefault(), u());
    });
  } else s || (e.textContent = t.text ?? "");
  return e;
}
function E(r, t, d, o, s) {
  const n = r.querySelector(".zc");
  if (!n) return;
  const a = d.pages ?? [];
  let e = n.querySelector("select");
  if (a.length < 2) {
    e?.remove();
    return;
  }
  e || (e = t.createElement("select"), e.setAttribute("aria-label", "Page"), e.addEventListener("change", () => s(e.value)), n.prepend(e)), e.replaceChildren(
    ...a.map((l) => {
      const i = t.createElement("option");
      return i.value = l.id, i.textContent = l.name || l.id, i;
    })
  ), e.value = o;
}
export {
  k as DESIGN_STYLE,
  z as designNote,
  E as renderPages
};
