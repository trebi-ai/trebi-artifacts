import { a as y } from "./ago-CF_2jbYY.js";
import { e as o } from "./el-CgTNz9X4.js";
import { f as w } from "./error-43e9aU-q.js";
async function S(t) {
  const n = await fetch(`${t.url}/sessions`);
  if (!n.ok) throw await w(n, "session route");
  const e = (await n.json().catch(() => null))?.sessions;
  return Array.isArray(e) ? e : [];
}
async function x(t, n) {
  const s = await fetch(t.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ session: n })
  });
  if (!s.ok) throw await w(s, "session route");
  return await s.json();
}
function m(t) {
  const n = t.lastTurn ? `last turn ${y(t.lastTurn, /* @__PURE__ */ new Date())}` : "";
  return {
    label: [t.agent, t.title ? `“${t.title}”` : ""].filter((s) => s !== "").join(" · "),
    detail: [t.folder ?? "", n].filter((s) => s !== "").join(" · ")
  };
}
function k(t) {
  const n = t.ownerDocument.activeElement;
  if (n === t) return null;
  const s = n?.closest("[data-session]");
  return s && t.contains(s) ? s.dataset.session ?? "" : void 0;
}
function D(t, n, s) {
  const e = t.ownerDocument, l = k(t), u = n.session?.id, c = [o(e, "h2", void 0, "Linked session")];
  n.reason && c.push(o(e, "p", "line", n.reason)), s.length === 0 && c.push(o(e, "p", "line", "No running sessions"));
  for (const i of s) {
    const a = i.id === u, r = o(e, "button", "row");
    r.type = "button", r.dataset.session = i.id, a && r.setAttribute("aria-current", "true");
    const f = o(e, "span", "check", a ? "✓" : "");
    f.setAttribute("aria-hidden", "true");
    const p = o(e, "span", "text"), h = m(i);
    p.append(o(e, "span", "label", h.label), o(e, "small", void 0, h.detail)), r.append(f, p), a && r.append(o(e, "span", "tag", "Linked")), c.push(r);
  }
  if (n.session) {
    const i = o(e, "button", "btn", "Unlink");
    i.type = "button", i.dataset.session = "";
    const a = o(e, "div", "foot");
    a.append(i), c.push(a);
  }
  if (t.replaceChildren(...c), l === void 0) return;
  const d = [...t.querySelectorAll(".row")], b = t.querySelector(".btn");
  (d.find((i) => i.dataset.session === (l === null ? u : l)) ?? (l === "" ? null : d[0]) ?? b ?? t).focus();
}
export {
  S as listSessions,
  D as renderPicker,
  x as setLink
};
