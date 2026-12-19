// Renders a compiled template with the values of the logic class. A lookup goes through the
// scope of a loop, then the values, then the methods of the component. `class` becomes
// `className`, `for` becomes `htmlFor`, a `style` text becomes an object, and an `on*`
// attribute takes a function from the values.
import { createElement, type ReactNode } from "react";
import { DCImport } from "./imports";
import type { Attr, Node, Part } from "./template";

type Dict = Record<string, unknown>;

/** The scope of a loop: the item of each enclosing `sc-for`, and `$index`. */
export interface Scope {
	[name: string]: unknown;
	$index?: number;
}

/** Reads a dotted path in the scope, then the values, then the component. */
export function lookup(path: string, scope: Scope, vals: Dict, self?: object): unknown {
	if (path === "$index") return scope.$index;
	const [head, ...rest] = path.split(".");
	if (head === undefined) return undefined;
	for (const base of [scope, vals, self]) {
		if (base === null || base === undefined || !(head in base)) continue;
		let v: unknown = (base as Dict)[head];
		for (const key of rest) {
			if (v === null || v === undefined) return undefined;
			v = (v as Dict)[key];
		}
		return v;
	}
	return undefined;
}

/** The value of a part: the text itself, a literal, or a lookup. */
export function value(part: Part, scope: Scope, vals: Dict, self?: object): unknown {
	if (typeof part === "string") return part;
	if ("lit" in part) return part.lit;
	return lookup(part.path, scope, vals, self);
}

const show = (v: unknown): string =>
	v === undefined ||
	v === null ||
	typeof v === "object" ||
	typeof v === "function" ||
	typeof v === "boolean"
		? ""
		: String(v);

/** The value of a part in a text: a method of the class runs, as a hole of the format does. */
function textValue(part: Part, scope: Scope, vals: Dict, self?: object): unknown {
	const v = value(part, scope, vals, self);
	return typeof v === "function" ? v.call(self) : v;
}

/** A text with holes: one lookup alone keeps its value, a mixed text joins the parts. */
function textOf(parts: Part[], scope: Scope, vals: Dict, self?: object): ReactNode {
	if (parts.length === 1) {
		const v = textValue(parts[0] as Part, scope, vals, self);
		return typeof v === "number" ? v : show(v);
	}
	// A hole that gives nothing leaves the two spaces that were around it.
	return parts
		.map((p) => show(textValue(p, scope, vals, self)))
		.join("")
		.replace(/\s+/g, " ");
}

/** Parses a style text (`a: b; c: d`) into the object that React takes. */
export function parseStyle(text: string): Dict {
	const out: Dict = {};
	for (const line of text.split(";")) {
		const at = line.indexOf(":");
		if (at < 0) continue;
		const name = line.slice(0, at).trim();
		const val = line.slice(at + 1).trim();
		if (name === "" || val === "") continue;
		out[styleName(name)] = val;
	}
	return out;
}

/** `border-radius` becomes `borderRadius`, `-webkit-x` becomes `WebkitX`. */
export function styleName(name: string): string {
	if (name.startsWith("--")) return name;
	return name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

/** `host-name` becomes `hostName`; `aria-label` and `data-x` stay as React takes them. */
export const camel = (name: string): string =>
	/^(aria|data)-/.test(name) ? name : styleName(name);

/** The name of an attribute in React, or null when the reader drops it. */
export function attrName(name: string): string | null {
	if (name.startsWith("hint-")) return null;
	if (name === "class") return "className";
	if (name === "for") return "htmlFor";
	if (/^on[a-z]/.test(name)) return `on${name[2]?.toUpperCase() ?? ""}${name.slice(3)}`;
	return name;
}

/** The attributes of a node as the props of its element. */
function propsOf(attrs: Attr[], scope: Scope, vals: Dict, self?: object): Dict {
	const props: Dict = {};
	for (const a of attrs) {
		const name = attrName(a.name);
		if (name === null) continue;
		const v =
			a.parts.length === 1
				? value(a.parts[0] as Part, scope, vals, self)
				: textOf(a.parts, scope, vals, self);
		if (v === undefined || v === null) continue;
		if (name === "style") {
			props.style = typeof v === "string" ? parseStyle(v) : v;
			continue;
		}
		if (/^on[A-Z]/.test(name)) {
			if (typeof v === "function") props[name] = v;
			continue;
		}
		if (typeof v === "object" || typeof v === "function") continue;
		props[name] = v;
	}
	return props;
}

/** The props of a `dc-import`: each attribute except `name` and `hint-*`, kebab to camel. */
export function importProps(attrs: Attr[], scope: Scope, vals: Dict, self?: object): Dict {
	const props: Dict = {};
	for (const a of attrs) {
		if (a.name === "name" || a.name.startsWith("hint-")) continue;
		const v =
			a.parts.length === 1
				? value(a.parts[0] as Part, scope, vals, self)
				: textOf(a.parts, scope, vals, self);
		if (v !== undefined && v !== null) props[camel(a.name)] = v;
	}
	return props;
}

/** The text of a style object or text, for the size box of an import. */
export function sizeOf(hint: string | undefined): Dict {
	const m = /^\s*([\d.]+)px\s*,\s*([\d.]+)px\s*$/.exec(hint ?? "");
	return m ? { width: `${m[1]}px`, height: `${m[2]}px` } : {};
}

/**
 * Renders the nodes. Each element gets `data-dc-id`, the path of its place in the tree, so
 * that a jump can find it after a change.
 */
export function render(
	nodes: Node[],
	vals: Dict,
	scope: Scope = {},
	self?: object,
	prefix = "",
): ReactNode[] {
	const out: ReactNode[] = [];
	nodes.forEach((n, i) => {
		const id = prefix ? `${prefix}.${i}` : String(i);
		switch (n.t) {
			case "text":
				out.push(textOf(n.parts, scope, vals, self));
				return;
			case "el":
				out.push(
					createElement(
						n.tag,
						{ ...propsOf(n.attrs, scope, vals, self), "data-dc-id": id },
						...render(n.kids, vals, scope, self, id),
					),
				);
				return;
			case "if": {
				let v = value(n.value, scope, vals, self);
				if (v === undefined && n.hint) v = value(n.hint, scope, vals, self);
				if (v) out.push(...render(n.kids, vals, scope, self, id));
				return;
			}
			case "for": {
				const list = value(n.list, scope, vals, self);
				const items = Array.isArray(list) ? list : undefined;
				if (items) {
					items.forEach((item, at) => {
						out.push(
							...render(n.kids, vals, { ...scope, [n.as]: item, $index: at }, self, `${id}.${at}`),
						);
					});
				} else if (list === undefined && n.hint) {
					for (let at = 0; at < n.hint; at++)
						out.push(...render(n.kids, vals, { ...scope, [n.as]: {} }, self, `${id}.${at}`));
				}
				return;
			}
			case "import":
				out.push(
					createElement(DCImport, {
						name: n.name,
						props: importProps(n.attrs, scope, vals, self),
						hint: textOf(attrParts(n.attrs, "hint-size"), scope, vals, self),
						"data-dc-id": id,
					}),
				);
		}
	});
	return out;
}

function attrParts(attrs: Attr[], name: string): Part[] {
	return attrs.find((a) => a.name === name)?.parts ?? [];
}
