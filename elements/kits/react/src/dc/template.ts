// The template of a Design board, parsed once into a tree with no DOM. A hole is a lookup
// `{{ a.b }}` in the values of the logic class and in the scope of a loop; `{{ $index }}` is
// the index of a loop. A literal is `{{ true }}`, `{{ 4 }}`, `{{ "text" }}` or `{{ null }}`.
// The reader runs no expression: a hole that is not a path gives undefined.

/** The part of a DOM that compile reads. A test gives a small fake with the same shape. */
export interface DomNode {
	nodeType: number;
	nodeName?: string;
	textContent: string;
	childNodes: DomNode[];
	/** An array of Attr, or the NamedNodeMap of an Element. */
	attributes?: unknown;
}

type Dict = Record<string, unknown>;

/** One change of a patch of the board, for the pill of the host and for a jump. */
export interface Change {
	kind: string;
	label: string;
	target: string;
}

export type Hole = { path: string };
export type Literal = { lit: unknown };
export type Part = string | Hole | Literal;

export interface Attr {
	name: string;
	parts: Part[];
}

export type Node =
	| { t: "el"; tag: string; attrs: Attr[]; kids: Node[] }
	| { t: "text"; parts: Part[] }
	| { t: "if"; value: Part; hint?: Part; kids: Node[] }
	| { t: "for"; list: Part; as: string; hint?: number; kids: Node[] }
	| { t: "import"; name: string; attrs: Attr[] };

const HOLE = /\{\{([^{}]*)\}\}/g;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
const PATH = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;

/** Reads one text with holes. A whitespace-only text gives no parts. */
export function parseParts(text: string): Part[] {
	const flat = text.replace(/\s+/g, " ");
	if (flat.trim() === "") return [];
	const parts: Part[] = [];
	let at = 0;
	for (const m of flat.matchAll(HOLE)) {
		const start = m.index ?? 0;
		if (start > at) parts.push(flat.slice(at, start));
		parts.push(parseHole(m[1] ?? ""));
		at = start + m[0].length;
	}
	if (at < flat.length) parts.push(flat.slice(at));
	return parts;
}

/** One hole: a literal, or a lookup by path. */
export function parseHole(src: string): Part {
	const s = src.trim();
	if (s === "true") return { lit: true };
	if (s === "false") return { lit: false };
	if (s === "null") return { lit: null };
	if (NUMBER.test(s)) return { lit: Number(s) };
	const quote = s[0];
	if ((quote === '"' || quote === "'") && s.length > 1 && s.endsWith(quote))
		return { lit: s.slice(1, -1) };
	return { path: PATH.test(s) ? s : s.replace(/\s+/g, "") };
}

/** True when a part is a lookup. */
export const isHole = (p: Part): p is Hole => typeof p === "object" && "path" in p;

const attrsOf = (el: DomNode): Attr[] => {
	const out: Attr[] = [];
	const list = el.attributes;
	if (Array.isArray(list)) {
		for (const a of list as { name: string; value: string }[])
			out.push({ name: a.name, parts: parseParts(a.value) });
	} else if (list && typeof (list as { length: number }).length === "number") {
		for (const a of list as NamedNodeMap) out.push({ name: a.name, parts: parseParts(a.value) });
	}
	return out;
};

/** The parts of one attribute of an element, or undefined. */
export function attr(el: DomNode, name: string): Attr | undefined {
	return attrsOf(el).find((a) => a.name === name);
}

/**
 * Parses the children of an `x-dc` element (or of an element of a template) into a tree.
 * A `helmet` child is not template: the boot moves its tags to the head.
 */
export function compile(root: DomNode): Node[] {
	const out: Node[] = [];
	for (const n of root.childNodes) {
		if (n.nodeType === 3) {
			const parts = parseParts(n.textContent);
			if (parts.length > 0) out.push({ t: "text", parts });
			continue;
		}
		if (n.nodeType !== 1) continue;
		const tag = (n.nodeName ?? "").toLowerCase();
		if (tag === "helmet") continue;
		if (tag === "sc-if") {
			const value = attr(n, "value")?.parts ?? [];
			const hint = attr(n, "hint-placeholder-val")?.parts ?? [];
			out.push({
				t: "if",
				value: single(value) ?? { lit: "" },
				...(hint.length > 0 ? { hint: single(hint) ?? { lit: "" } } : {}),
				kids: compile(n),
			});
			continue;
		}
		if (tag === "sc-for") {
			const list = attr(n, "list")?.parts ?? [];
			const as = text(attr(n, "as")?.parts ?? []) || "item";
			const count = Number(text(attr(n, "hint-placeholder-count")?.parts ?? []));
			out.push({
				t: "for",
				list: single(list) ?? { lit: [] },
				as,
				...(Number.isInteger(count) && count > 0 ? { hint: count } : {}),
				kids: compile(n),
			});
			continue;
		}
		if (tag === "dc-import") {
			const name = text(attr(n, "name")?.parts ?? []);
			if (name) out.push({ t: "import", name, attrs: attrsOf(n) });
			continue;
		}
		out.push({ t: "el", tag, attrs: attrsOf(n), kids: compile(n) });
	}
	return out;
}

function single(parts: Part[]): Part | undefined {
	return parts.length === 1 ? parts[0] : parts.length === 0 ? undefined : { lit: text(parts) };
}

/** The text of parts that have no hole. */
function text(parts: Part[]): string {
	return parts.map((p) => (typeof p === "string" ? p : "")).join("");
}

/** A short text of a node, for the label of a change. */
export function labelOf(node: Node): string {
	switch (node.t) {
		case "text":
			return textOf(node.parts).slice(0, 80);
		case "el": {
			const cls = node.attrs.find((a) => a.name === "class");
			return cls ? `<${node.tag} class="${textOf(cls.parts)}">` : `<${node.tag}>`;
		}
		case "if":
			return `<sc-if ${textOf([node.value])}>`;
		case "for":
			return `<sc-for ${textOf([node.list])}>`;
		case "import":
			return `<dc-import ${node.name}>`;
	}
}

/** The text of parts with each lookup as its path. */
export function textOf(parts: Part[]): string {
	return parts
		.map((p) => {
			if (typeof p === "string") return p;
			if ("lit" in p) return String(p.lit);
			return `{{${p.path}}}`;
		})
		.join("");
}

/** The text of a node and of its children, to compare two trees. */
export function serialize(nodes: Node[]): string {
	return nodes
		.map((n) => {
			switch (n.t) {
				case "text":
					return `t(${textOf(n.parts)})`;
				case "el":
					return `e(${n.tag}[${n.attrs.map((a) => `${a.name}=${textOf(a.parts)}`).join(",")}]${serialize(n.kids)})`;
				case "if":
					return `i(${textOf([n.value])}${n.hint ? `|${textOf([n.hint])}` : ""}:${serialize(n.kids)})`;
				case "for":
					return `f(${textOf([n.list])}:${n.as}${n.hint ? `:${n.hint}` : ""}:${serialize(n.kids)})`;
				case "import":
					return `m(${n.name}[${n.attrs.map((a) => `${a.name}=${textOf(a.parts)}`).join(",")}])`;
			}
			return "";
		})
		.join("");
}

/** The parts of a Design board: the tree of its template, its logic script and its props. */
export interface Board {
	tree: Node[];
	template: string;
	script: string;
	props: Dict;
}

/**
 * Reads a .dc.html text. The props are the defaults of `data-props`; the hints of the editor
 * and `$preview` stay out.
 */
export function parseBoard(text: string): Board | null {
	const doc = new DOMParser().parseFromString(text, "text/html");
	const root = doc.querySelector("x-dc");
	if (!root) return null;
	const script = doc.querySelector("script[data-dc-script]");
	return {
		tree: compile(root as unknown as DomNode),
		template: root.innerHTML,
		script: script?.textContent ?? "",
		props: propsOf(script?.getAttribute("data-props") ?? null),
	};
}

/** The props of the `data-props` of a board script: the default of each prop. */
export function propsOf(raw: string | null): Dict {
	const props: Dict = {};
	if (!raw) return props;
	try {
		const hints = JSON.parse(raw) as Dict;
		for (const [key, hint] of Object.entries(hints)) {
			if (key === "$preview" || !hint || typeof hint !== "object") continue;
			if ("default" in hint) props[key] = (hint as Dict).default;
		}
	} catch {
		// A data-props that is not JSON gives no props.
	}
	return props;
}

const kidsOf = (n: Node): Node[] | null =>
	n.t === "el" || n.t === "if" || n.t === "for" ? n.kids : null;
const headOf = (n: Node): string =>
	n.t === "el"
		? `e(${n.tag}`
		: n.t === "if"
			? `i(${textOf([n.value])}`
			: n.t === "for"
				? `f(${textOf([n.list])}:${n.as}`
				: n.t;

/** A change of a text names the element around it: that is the node that a jump outlines. */
function changed(n: Node, id: string, parent: string): Change {
	return {
		kind: n.t === "text" ? "text" : n.t === "import" ? "board" : "attr",
		label: labelOf(n),
		target: n.t === "text" ? parent : id,
	};
}

/** The nodes that differ between two trees, in the order of the tree, at most 8. */
export function diffTrees(old: Node[], next: Node[], prefix = "", out: Change[] = []): Change[] {
	const count = Math.max(old.length, next.length);
	for (let i = 0; i < count && out.length < 8; i++) {
		const a = old[i];
		const b = next[i];
		const id = prefix ? `${prefix}.${i}` : String(i);
		if (a === undefined || b === undefined) {
			if (b) out.push(changed(b, id, prefix));
			continue;
		}
		if (serialize([a]) === serialize([b])) continue;
		const ka = kidsOf(a);
		const kb = kidsOf(b);
		if (ka && kb && headOf(a) === headOf(b)) diffTrees(ka, kb, id, out);
		else out.push(changed(b, id, prefix));
	}
	return out;
}
