import { r as p, a as J } from "./chunks/index-C_rwqks3.js";
import { c as G } from "./chunks/client-DmX9_EAF.js";
function Q(e, t, r, n) {
  if (e === "$index") return t.$index;
  const [o, ...s] = e.split(".");
  if (o !== void 0)
    for (const i of [t, r, n]) {
      if (i == null || !(o in i)) continue;
      let c = i[o];
      for (const f of s) {
        if (c == null) return;
        c = c[f];
      }
      return c;
    }
}
function y(e, t, r, n) {
  return typeof e == "string" ? e : "lit" in e ? e.lit : Q(e.path, t, r, n);
}
const N = (e) => e == null || typeof e == "object" || typeof e == "function" || typeof e == "boolean" ? "" : String(e);
function q(e, t, r, n) {
  const o = y(e, t, r, n);
  return typeof o == "function" ? o.call(n) : o;
}
function S(e, t, r, n) {
  if (e.length === 1) {
    const o = q(e[0], t, r, n);
    return typeof o == "number" ? o : N(o);
  }
  return e.map((o) => N(q(o, t, r, n))).join("").replace(/\s+/g, " ");
}
function X(e) {
  const t = {};
  for (const r of e.split(";")) {
    const n = r.indexOf(":");
    if (n < 0) continue;
    const o = r.slice(0, n).trim(), s = r.slice(n + 1).trim();
    o === "" || s === "" || (t[_(o)] = s);
  }
  return t;
}
function _(e) {
  return e.startsWith("--") ? e : e.replace(/-([a-z])/g, (t, r) => r.toUpperCase());
}
const Y = (e) => /^(aria|data)-/.test(e) ? e : _(e);
function tt(e) {
  return e.startsWith("hint-") ? null : e === "class" ? "className" : e === "for" ? "htmlFor" : /^on[a-z]/.test(e) ? `on${e[2]?.toUpperCase() ?? ""}${e.slice(3)}` : e;
}
function et(e, t, r, n) {
  const o = {};
  for (const s of e) {
    const i = tt(s.name);
    if (i === null) continue;
    const c = s.parts.length === 1 ? y(s.parts[0], t, r, n) : S(s.parts, t, r, n);
    if (c != null) {
      if (i === "style") {
        o.style = typeof c == "string" ? X(c) : c;
        continue;
      }
      if (/^on[A-Z]/.test(i)) {
        typeof c == "function" && (o[i] = c);
        continue;
      }
      typeof c == "object" || typeof c == "function" || (o[i] = c);
    }
  }
  return o;
}
function rt(e, t, r, n) {
  const o = {};
  for (const s of e) {
    if (s.name === "name" || s.name.startsWith("hint-")) continue;
    const i = s.parts.length === 1 ? y(s.parts[0], t, r, n) : S(s.parts, t, r, n);
    i != null && (o[Y(s.name)] = i);
  }
  return o;
}
function nt(e) {
  const t = /^\s*([\d.]+)px\s*,\s*([\d.]+)px\s*$/.exec(e ?? "");
  return t ? { width: `${t[1]}px`, height: `${t[2]}px` } : {};
}
function v(e, t, r = {}, n, o = "") {
  const s = [];
  return e.forEach((i, c) => {
    const f = o ? `${o}.${c}` : String(c);
    switch (i.t) {
      case "text":
        s.push(S(i.parts, r, t, n));
        return;
      case "el":
        s.push(
          p.createElement(
            i.tag,
            { ...et(i.attrs, r, t, n), "data-dc-id": f },
            ...v(i.kids, t, r, n, f)
          )
        );
        return;
      case "if": {
        let d = y(i.value, r, t, n);
        d === void 0 && i.hint && (d = y(i.hint, r, t, n)), d && s.push(...v(i.kids, t, r, n, f));
        return;
      }
      case "for": {
        const d = y(i.list, r, t, n), u = Array.isArray(d) ? d : void 0;
        if (u)
          u.forEach((a, l) => {
            s.push(
              ...v(i.kids, t, { ...r, [i.as]: a, $index: l }, n, `${f}.${l}`)
            );
          });
        else if (d === void 0 && i.hint)
          for (let a = 0; a < i.hint; a++)
            s.push(...v(i.kids, t, { ...r, [i.as]: {} }, n, `${f}.${a}`));
        return;
      }
      case "import":
        s.push(
          p.createElement(xt, {
            name: i.name,
            props: rt(i.attrs, r, t, n),
            hint: S(ot(i.attrs, "hint-size"), r, t, n),
            "data-dc-id": f
          })
        );
    }
  }), s;
}
function ot(e, t) {
  return e.find((r) => r.name === t)?.parts ?? [];
}
const it = "trebi-artifact/1";
function $(e, t) {
  if (parent === window) return;
  const r = { v: it, type: "event", name: e };
  t !== void 0 && (r.data = t), parent.postMessage(r, "*");
}
function T(e) {
  const t = e instanceof Error ? e : new Error(String(e));
  $("page.error", { message: t.message, ...t.stack ? { stack: t.stack } : {} });
}
function M(e) {
  const t = e instanceof Error ? `${e.message}${e.stack ? `

${e.stack}` : ""}` : String(e);
  return p.createElement(
    "pre",
    {
      role: "alert",
      "data-dc-error": "",
      style: {
        margin: 16,
        padding: 12,
        overflow: "auto",
        whiteSpace: "pre-wrap",
        border: "1px solid #e2703a",
        borderRadius: 8,
        background: "#fff6f2",
        color: "#a33",
        font: "12px/1.5 ui-monospace, Menlo, monospace"
      }
    },
    t
  );
}
class R extends p.Component {
  /** The template of the board. The boot sets it on the class of each board. */
  static tree = null;
  state = {};
  renderVals() {
    return {};
  }
  render() {
    const t = this.constructor.tree;
    if (!t) return null;
    const r = this.renderVals();
    return v(t, r && typeof r == "object" ? r : {}, {}, this);
  }
}
function B(e) {
  try {
    const r = new Function(
      "DCLogic",
      "React",
      `"use strict";
${e}
;return typeof Component === "undefined" ? undefined : Component;`
    )(R, J);
    if (typeof r != "function" || !(r.prototype instanceof R))
      throw new Error("The script of the board must declare `class Component extends DCLogic`.");
    return r;
  } catch (t) {
    const r = t instanceof SyntaxError ? st(e, t) : t;
    return T(r), ct(r);
  }
}
function st(e, t) {
  try {
    new Function(e);
  } catch {
    try {
      globalThis.eval(e);
    } catch (r) {
      return r;
    }
  }
  return t;
}
function ct(e) {
  return class extends R {
    render() {
      return M(e);
    }
  };
}
const at = /\{\{([^{}]*)\}\}/g, ut = /^-?\d+(?:\.\d+)?$/, lt = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;
function j(e) {
  const t = e.replace(/\s+/g, " ");
  if (t.trim() === "") return [];
  const r = [];
  let n = 0;
  for (const o of t.matchAll(at)) {
    const s = o.index ?? 0;
    s > n && r.push(t.slice(n, s)), r.push(ft(o[1] ?? "")), n = s + o[0].length;
  }
  return n < t.length && r.push(t.slice(n)), r;
}
function ft(e) {
  const t = e.trim();
  if (t === "true") return { lit: !0 };
  if (t === "false") return { lit: !1 };
  if (t === "null") return { lit: null };
  if (ut.test(t)) return { lit: Number(t) };
  const r = t[0];
  return (r === '"' || r === "'") && t.length > 1 && t.endsWith(r) ? { lit: t.slice(1, -1) } : { path: lt.test(t) ? t : t.replace(/\s+/g, "") };
}
const D = (e) => {
  const t = [], r = e.attributes;
  if (Array.isArray(r))
    for (const n of r)
      t.push({ name: n.name, parts: j(n.value) });
  else if (r && typeof r.length == "number")
    for (const n of r) t.push({ name: n.name, parts: j(n.value) });
  return t;
};
function g(e, t) {
  return D(e).find((r) => r.name === t);
}
function k(e) {
  const t = [];
  for (const r of e.childNodes) {
    if (r.nodeType === 3) {
      const o = j(r.textContent);
      o.length > 0 && t.push({ t: "text", parts: o });
      continue;
    }
    if (r.nodeType !== 1) continue;
    const n = (r.nodeName ?? "").toLowerCase();
    if (n !== "helmet") {
      if (n === "sc-if") {
        const o = g(r, "value")?.parts ?? [], s = g(r, "hint-placeholder-val")?.parts ?? [];
        t.push({
          t: "if",
          value: O(o) ?? { lit: "" },
          ...s.length > 0 ? { hint: O(s) ?? { lit: "" } } : {},
          kids: k(r)
        });
        continue;
      }
      if (n === "sc-for") {
        const o = g(r, "list")?.parts ?? [], s = E(g(r, "as")?.parts ?? []) || "item", i = Number(E(g(r, "hint-placeholder-count")?.parts ?? []));
        t.push({
          t: "for",
          list: O(o) ?? { lit: [] },
          as: s,
          ...Number.isInteger(i) && i > 0 ? { hint: i } : {},
          kids: k(r)
        });
        continue;
      }
      if (n === "dc-import") {
        const o = E(g(r, "name")?.parts ?? []);
        o && t.push({ t: "import", name: o, attrs: D(r) });
        continue;
      }
      t.push({ t: "el", tag: n, attrs: D(r), kids: k(r) });
    }
  }
  return t;
}
function O(e) {
  return e.length === 1 ? e[0] : e.length === 0 ? void 0 : { lit: E(e) };
}
function E(e) {
  return e.map((t) => typeof t == "string" ? t : "").join("");
}
function pt(e) {
  switch (e.t) {
    case "text":
      return h(e.parts).slice(0, 80);
    case "el": {
      const t = e.attrs.find((r) => r.name === "class");
      return t ? `<${e.tag} class="${h(t.parts)}">` : `<${e.tag}>`;
    }
    case "if":
      return `<sc-if ${h([e.value])}>`;
    case "for":
      return `<sc-for ${h([e.list])}>`;
    case "import":
      return `<dc-import ${e.name}>`;
  }
}
function h(e) {
  return e.map((t) => typeof t == "string" ? t : "lit" in t ? String(t.lit) : `{{${t.path}}}`).join("");
}
function w(e) {
  return e.map((t) => {
    switch (t.t) {
      case "text":
        return `t(${h(t.parts)})`;
      case "el":
        return `e(${t.tag}[${t.attrs.map((r) => `${r.name}=${h(r.parts)}`).join(",")}]${w(t.kids)})`;
      case "if":
        return `i(${h([t.value])}${t.hint ? `|${h([t.hint])}` : ""}:${w(t.kids)})`;
      case "for":
        return `f(${h([t.list])}:${t.as}${t.hint ? `:${t.hint}` : ""}:${w(t.kids)})`;
      case "import":
        return `m(${t.name}[${t.attrs.map((r) => `${r.name}=${h(r.parts)}`).join(",")}])`;
    }
    return "";
  }).join("");
}
function U(e) {
  const t = new DOMParser().parseFromString(e, "text/html"), r = t.querySelector("x-dc");
  if (!r) return null;
  const n = t.querySelector("script[data-dc-script]");
  return {
    tree: k(r),
    template: r.innerHTML,
    script: n?.textContent ?? "",
    props: H(n?.getAttribute("data-props") ?? null)
  };
}
function H(e) {
  const t = {};
  if (!e) return t;
  try {
    const r = JSON.parse(e);
    for (const [n, o] of Object.entries(r))
      n === "$preview" || !o || typeof o != "object" || "default" in o && (t[n] = o.default);
  } catch {
  }
  return t;
}
const W = (e) => e.t === "el" || e.t === "if" || e.t === "for" ? e.kids : null, P = (e) => e.t === "el" ? `e(${e.tag}` : e.t === "if" ? `i(${h([e.value])}` : e.t === "for" ? `f(${h([e.list])}:${e.as}` : e.t;
function z(e, t, r) {
  return {
    kind: e.t === "text" ? "text" : e.t === "import" ? "board" : "attr",
    label: pt(e),
    target: e.t === "text" ? r : t
  };
}
function K(e, t, r = "", n = []) {
  const o = Math.max(e.length, t.length);
  for (let s = 0; s < o && n.length < 8; s++) {
    const i = e[s], c = t[s], f = r ? `${r}.${s}` : String(s);
    if (i === void 0 || c === void 0) {
      c && n.push(z(c, f, r));
      continue;
    }
    if (w([i]) === w([c])) continue;
    const d = W(i), u = W(c);
    d && u && P(i) === P(c) ? K(d, u, f, n) : n.push(z(c, f, r));
  }
  return n;
}
const dt = 8, L = /* @__PURE__ */ new Map();
let I = null;
function ht(e) {
  I = new URL("./", e), L.clear();
}
const F = () => L;
function Z(e) {
  if (!I) return null;
  try {
    return new URL(`${e}.dc.html`, I).href;
  } catch {
    return null;
  }
}
const mt = (e, t) => e.includes(t) || e.length >= dt;
function gt(e, t) {
  const r = Z(t);
  return r && mt(e, r) ? `Import cycle: ${t}.dc.html` : null;
}
async function yt(e) {
  const t = L.get(e);
  if (t) return t;
  const r = await fetch(e, { cache: "no-store" });
  if (!r.ok) throw new Error(`Could not read ${e.split("/").pop() ?? e} (${r.status}).`);
  const n = U(await r.text());
  if (!n) throw new Error(`${e.split("/").pop() ?? e} is not a Design board.`);
  const o = B(n.script);
  o.tree = n.tree;
  const s = {
    href: e,
    template: n.template,
    script: n.script,
    tree: n.tree,
    Comp: o
  };
  return L.set(e, s), s;
}
const $t = p.createContext([]), V = $t;
class xt extends p.Component {
  static contextType = V;
  state = { status: "loading", loaded: null, error: null };
  componentDidMount() {
    this.#e();
  }
  componentDidUpdate(t) {
    t.name !== this.props.name && this.#e();
  }
  async #e() {
    const t = Z(this.props.name);
    if (!t)
      return this.#t(new Error(`The board has no folder for ${this.props.name}.dc.html.`));
    const r = gt(this.context, this.props.name);
    if (r) return this.#t(new Error(r));
    try {
      this.setState({ status: "ok", loaded: await yt(t), error: null });
    } catch (n) {
      this.#t(n);
    }
  }
  #t(t) {
    T(t), this.setState({ status: "error", loaded: null, error: t });
  }
  render() {
    const { loaded: t, status: r, error: n } = this.state;
    return r === "ok" && t ? (t.Comp.tree = t.tree, p.createElement(
      V.Provider,
      { value: [...this.context, t.href] },
      p.createElement(t.Comp, this.props.props)
    )) : r === "error" ? M(n) : p.createElement(
      "div",
      {
        "data-dc-loading": this.props.name,
        style: { boxSizing: "border-box", ...nt(String(this.props.hint ?? "")) }
      },
      `Loading ${this.props.name}…`
    );
  }
}
function bt(e) {
  const t = (r) => {
    if (r.defaultPrevented || r.button !== 0 || r.metaKey || r.ctrlKey || r.shiftKey || r.altKey)
      return;
    const n = r.target?.closest?.("a[href]");
    if (!n || n.hasAttribute("download")) return;
    const o = n.getAttribute("target");
    if (o && o !== "_self") return;
    const s = n.getAttribute("href") ?? "";
    if (s.startsWith("#")) {
      r.preventDefault();
      const c = s.slice(1);
      c && e.document.getElementById(c)?.scrollIntoView({ block: "start" });
      return;
    }
    let i;
    try {
      i = new URL(s, e.document.baseURI);
    } catch {
      return;
    }
    if (i.origin === new URL(e.location.href).origin) {
      (s === "/" || s.startsWith("/?")) && (r.preventDefault(), $("canvas.link", { href: "/" }));
      return;
    }
    i.protocol !== "https:" && i.protocol !== "http:" || (r.preventDefault(), e.open(i.href, "_blank", "noopener") || $("canvas.link", { href: i.href }));
  };
  return e.document.addEventListener("click", t, !0), () => e.document.removeEventListener("click", t, !0);
}
const vt = "trebi-artifact/1";
document.documentElement.setAttribute("data-dc", "");
function kt() {
  const e = document.querySelector("x-dc");
  if (!e) return null;
  const t = document.querySelector("script[data-dc-script]");
  return wt(e), {
    tree: k(e),
    template: e.innerHTML,
    script: t?.textContent ?? "",
    props: H(t?.getAttribute("data-props") ?? null)
  };
}
function wt(e) {
  const t = e.querySelector("helmet");
  if (t)
    for (const r of [...t.children]) {
      const n = r.tagName.toLowerCase();
      (n === "style" || n === "meta" || n === "link" && r.getAttribute("rel") === "stylesheet" && (r.getAttribute("href") ?? "").startsWith("https://fonts.googleapis.com/")) && document.head.append(r);
    }
}
class Ct extends p.Component {
  state = { error: null };
  static getDerivedStateFromError(t) {
    return { error: t };
  }
  componentDidCatch(t, r) {
    T(t);
  }
  render() {
    return this.state.error ? M(this.state.error) : this.props.children;
  }
}
class Et extends p.Component {
  render() {
    const { Comp: t, tree: r, props: n } = this.props;
    return t.tree = r, p.createElement(t, n);
  }
}
const St = document.querySelector("x-dc"), Lt = document.querySelector("script[data-dc-script]"), A = kt();
if (A) {
  ht(new URL(location.href)), bt(window);
  let t = { Comp: B(A.script), ...A };
  const r = document.createElement("div");
  document.body.append(r);
  const n = G.createRoot(r);
  St?.remove(), Lt?.remove();
  const o = () => n.render(p.createElement(Ct, null, p.createElement(Et, t)));
  o();
  const s = (u) => location.pathname.endsWith(`/${u.split("/").map(encodeURIComponent).join("/")}`), i = (u) => {
    const a = `/${u.split("/").map(encodeURIComponent).join("/")}`;
    for (const l of F().keys())
      if (new URL(l).pathname.endsWith(a)) return !0;
    return !1;
  }, c = (u) => fetch(u, { cache: "no-store" }).then(
    (a) => a.ok ? a.text() : "",
    () => ""
  ), f = async (u) => {
    if (u.some(s)) {
      const l = U(await c(location.href));
      if (!l) return;
      if (l.script !== t.script) return $("page.remount");
      if (l.template === t.template) return;
      const x = K(t.tree, l.tree);
      t = { ...t, tree: l.tree, template: l.template }, o(), $("page.patched", { changes: x });
      return;
    }
    let a = !1;
    for (const l of u) {
      if (!i(l)) continue;
      const x = `/${l.split("/").map(encodeURIComponent).join("/")}`;
      for (const [m, C] of F()) {
        if (!new URL(m).pathname.endsWith(x)) continue;
        const b = U(await c(m));
        if (b) {
          if (b.script !== C.script) return $("page.remount");
          b.template !== C.template && (C.tree = b.tree, C.template = b.template, a = !0);
        }
      }
    }
    a && o();
  }, d = (u) => {
    const a = CSS.escape(u), l = document.querySelector(`[data-dc-id="${a}"]`) ?? document.querySelector(`[data-dc-id^="${a}."]`);
    if (!l) return;
    const x = matchMedia("(prefers-reduced-motion: reduce)").matches;
    l.scrollIntoView({ block: "start", behavior: x ? "auto" : "smooth" });
    const m = l.style;
    m.outline = "2px solid currentColor", m.outlineOffset = "2px", setTimeout(() => {
      m.outline = "", m.outlineOffset = "";
    }, 1200);
  };
  addEventListener("message", (u) => {
    const a = u.data;
    a?.v !== vt || a.type !== "event" || (a.name === "files.changed" ? f(Array.isArray(a.data?.paths) ? a.data.paths : []) : a.name === "live.jump" && typeof a.data?.target == "string" && d(a.data.target));
  });
}
