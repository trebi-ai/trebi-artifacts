const f = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=menuitem], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=option]";
function* a(e) {
  for (const o of e.querySelectorAll("*"))
    yield o, o.shadowRoot && (yield* a(o.shadowRoot));
}
function c(e) {
  const o = e.getAttribute("part"), t = e.textContent?.trim().replace(/\s+/g, " ").slice(0, 30), n = `${e.localName}${e.id ? `#${e.id}` : ""}${o ? `[part="${o}"]` : ""}${t ? ` "${t}"` : ""}`, i = e.getRootNode();
  return i instanceof ShadowRoot ? `${i.host.localName} > ${n}` : n;
}
function s(e) {
  const o = getComputedStyle(e);
  if (o.visibility === "hidden" || o.opacity === "0") return null;
  const t = e.getBoundingClientRect();
  return t.width <= 1 || t.height <= 1 || t.bottom <= 0 || t.right <= 0 ? null : t;
}
function m(e) {
  return e.localName !== "a" || getComputedStyle(e).display !== "inline" ? !1 : (e.parentElement?.textContent?.trim() ?? "").length > (e.textContent?.trim().length ?? 0);
}
function p() {
  const e = [];
  for (const o of a(document.body)) {
    if (!o.matches(f) || o.matches(":disabled") || m(o) || !s(o)) continue;
    const n = (o instanceof HTMLInputElement && /^(checkbox|radio)$/.test(o.type) && o.labels?.[0] || o).getBoundingClientRect();
    n.width >= 44 - 0.5 && n.height >= 44 - 0.5 || e.push({
      kind: "target",
      target: c(o),
      message: `The control is ${Math.round(n.width)} × ${Math.round(n.height)} px. Make it at least 44 × 44 px.`
    });
  }
  return e;
}
function g() {
  const e = [[document.documentElement, document.body]];
  for (const t of a(document.body)) {
    const n = t.getRootNode();
    !(n instanceof ShadowRoot) || n.host.localName !== "t-app" || t.matches('[part="main"], .pane') && s(t) && e.push([t, n.host]);
  }
  const o = [];
  for (const [t, n] of e) {
    const i = t.scrollWidth - t.clientWidth;
    if (i <= 0) continue;
    let l = t, d = 0;
    for (const u of a(n)) {
      const r = s(u);
      r && r.right > d && (d = r.right, l = u);
    }
    o.push({
      kind: "overflow",
      target: c(l),
      message: `The page scrolls ${i} px sideways.`
    });
  }
  return o;
}
async function w() {
  const { default: e } = await import("./chunks/axe-wlALyP3a.js").then((t) => t.a), { violations: o } = await e.run(document, { resultTypes: ["violations"] });
  return o.flatMap(
    (t) => t.impact === "moderate" || t.impact === "serious" || t.impact === "critical" ? t.nodes.map((n) => ({
      kind: "axe",
      impact: t.impact,
      rule: t.id,
      target: n.target.flat().join(" > "),
      message: t.help
    })) : []
  );
}
const h = () => [...a(document.body)].filter((e) => e.dataset.state === "loading");
async function b(e) {
  const o = Date.now() + (e.wait ?? 5e3);
  for (; h().length > 0 && Date.now() < o; ) await new Promise((n) => setTimeout(n, 50));
  const t = h().map((n) => ({
    kind: "not_ready",
    target: c(n),
    message: "The part is still loading."
  }));
  return t.push(...g()), e.targets && t.push(...p()), e.axe && t.push(...await w()), { width: innerWidth, height: innerHeight, findings: t };
}
window.__trebiProbe = b;
export {
  b as probe
};
