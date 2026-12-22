import { M as m } from "./protocol-DTzXjIEl.js";
const h = (c) => [...c.querySelectorAll("input, textarea, select")];
function f(c, a, n) {
  const l = [...a.querySelectorAll("*")], i = h(a);
  h(c).forEach((t, o) => {
    const e = i[o];
    e && (t instanceof HTMLTextAreaElement ? e.textContent = t.value : t instanceof HTMLSelectElement ? [...e.children].forEach((r, s) => {
      r.toggleAttribute("selected", t.options[s]?.selected ?? !1);
    }) : t.type === "checkbox" || t.type === "radio" ? e.toggleAttribute("checked", t.checked) : e.setAttribute("value", t.value));
  }), c.querySelectorAll("canvas").forEach((t, o) => {
    const e = l.filter((s) => s.localName === "canvas")[o];
    if (!e) return;
    const r = n.createElement("img");
    for (const s of t.attributes) r.setAttribute(s.name, s.value);
    r.setAttribute("width", String(t.width)), r.setAttribute("height", String(t.height));
    try {
      r.src = t.toDataURL();
    } catch {
    }
    e.replaceWith(r);
  });
  const u = [];
  return [...c.querySelectorAll("*")].forEach((t, o) => {
    const e = t.shadowRoot;
    if (!e || !l[o]) return;
    const r = l[o].attachShadow({ mode: "open" });
    r.append(...[...e.childNodes].map((s) => s.cloneNode(!0))), u.push(r, ...f(e, r, n));
  }), u;
}
function p(c, a = m) {
  const n = c.documentElement.cloneNode(!0), l = f(c.documentElement, n, c);
  for (const o of n.querySelectorAll("[data-comment-ui], script")) o.remove();
  for (const o of n.querySelectorAll("*"))
    for (const e of [...o.attributes]) /^on/i.test(e.name) && o.removeAttribute(e.name);
  const i = l.length && n.getHTML ? n.getHTML({ shadowRoots: l }).replace(/^<!doctype[^>]*>\s*/i, "") : n.innerHTML, t = `<!doctype html>
${n.cloneNode(!1).outerHTML.replace("</html>", i)}</html>`;
  return new TextEncoder().encode(t).length > a ? { skipped: "too_large" } : { html: t };
}
export {
  p as domSnapshot
};
