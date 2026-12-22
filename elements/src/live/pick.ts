// The picker of comment mode. live.js and board.js load this chunk only when the host sends a
// comment event, so their own budgets stay small. In comment mode a click or a text selection
// posts comment.pick, and the pins of the threads show in a layer that the styles of the page
// do not reach. A board answers the probes of its canvas viewer.
import type { Anchor, ElementAnchor, Pin } from "../runtime/protocol";
import { post } from "./sync";

export type PickModule = typeof import("./pick");

const STYLE = `
:host { position: absolute; top: 0; left: 0; width: 100%; z-index: 2147483647; pointer-events: none; }
.pin { position: absolute; right: 4px; width: 24px; height: 24px; box-sizing: border-box; padding: 0; border: 0; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: var(--t-primary, #2f6fe4); color: #fff; box-shadow: 0 0 0 2px var(--t-background, #fff); font: 700 12px/24px var(--t-font-sans, system-ui); text-align: center; cursor: pointer; pointer-events: auto; }
.pin span { display: block; transform: rotate(45deg); }
.pin.addressed { background: var(--t-muted-foreground, #6b7280); }
.pin:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
`;

let on = false;
let layer: ShadowRoot | null = null;
/** The style of the layer. It stays in the layer when the pins are drawn again. */
let css: HTMLStyleElement | null = null;
let pins: Pin[] = [];
let outlined: { el: HTMLElement; outline: string; offset: string } | null = null;
let cursor = "";
/** The point of the last pointerdown, and whether it moved: the click that ends a drag selects text. */
let down: [number, number] | null = null;
let dragged = false;

/** The events of the host: the mode, the pins, and the probes of the canvas viewer. */
export function onComment(name: string, data: unknown): void {
	const d = (data ?? {}) as Record<string, unknown>;
	if (name === "comment.mode") mode(d.on === true);
	else if (name === "comment.pins") setPins(Array.isArray(d.pins) ? (d.pins as Pin[]) : []);
	else if (name === "comment.probe") probe(d);
}

/** The element of a pick: the element itself, or the nearest one up from it that is not an inline text span or has a data-oid. Null for the ground of the page: a comment points at a thing in it. */
function pickable(el: Element | null): Element | null {
	if (!el || el === document.documentElement || el === document.body) return null;
	for (let cur: Element | null = el; cur && cur !== document.body; cur = cur.parentElement)
		if (cur.hasAttribute("data-oid") || getComputedStyle(cur).display !== "inline") return cur;
	return el;
}

/** The anchor of an element: its data-oid, its id, a path from body, its tag, an excerpt of its text, and its box in pixels of the document. Each step of the path is the tag name, with its 1-based place among the siblings of that tag in brackets when there is more than one, for example `body/main/p[2]`. */
export function locate(el: Element): ElementAnchor {
	const r = el.getBoundingClientRect();
	const oid = el.getAttribute("data-oid");
	const path: string[] = [];
	for (let cur: Element | null = el; cur && cur !== document.body; cur = cur.parentElement) {
		const same = cur.parentElement
			? [...cur.parentElement.children].filter((c) => c.localName === cur.localName)
			: [cur];
		path.unshift(same.length > 1 ? `${cur.localName}[${same.indexOf(cur) + 1}]` : cur.localName);
	}
	return {
		...(oid ? { oid } : {}),
		...(el.id ? { id: el.id } : {}),
		path: ["body", ...path].join("/"),
		tag: el.localName,
		text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
		box: {
			x: Math.round(r.left + scrollX),
			y: Math.round(r.top + scrollY),
			w: Math.round(r.width),
			h: Math.round(r.height),
		},
	};
}

/** The element of an anchor: by its data-oid, by its id, then by its path. Null when the page has none. */
export function find(doc: Document, a: ElementAnchor): Element | null {
	if (a.oid) return doc.querySelector(`[data-oid="${CSS.escape(a.oid)}"]`);
	if (a.id) return doc.getElementById(a.id);
	// The place of a step in brackets is nth-of-type in CSS.
	try {
		return a.path ? doc.querySelector(a.path.replace(/\[(\d+)\]/g, ":nth-of-type($1)")) : null;
	} catch {
		return null;
	}
}

/** The first text node that holds the quote, in its block when the anchor names one. */
function quoteNode(a: Anchor): Text | null {
	const scope = (a.element && find(document, a.element)) || document.body;
	const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
	for (let n = walker.nextNode(); n; n = walker.nextNode())
		if ((n.textContent ?? "").includes(a.quote ?? "")) return n as Text;
	return null;
}

/** The rectangle of the place of an anchor in the page. Null when the page has no such place. */
function boxOf(a: Anchor): DOMRect | null {
	if (a.element) return find(document, a.element)?.getBoundingClientRect() ?? null;
	const n = a.quote ? quoteNode(a) : null;
	if (!n) return null;
	const r = document.createRange();
	r.setStart(n, (n.textContent ?? "").indexOf(a.quote ?? ""));
	r.setEnd(n, r.startOffset + (a.quote?.length ?? 0));
	return r.getBoundingClientRect();
}

/** The text anchor of a selection: the quote, the 32 characters before it in its block and the 32 after it in the block where it ends, and the element of the block. Null when the selection has no text. */
function textAnchor(range: Range): Anchor | null {
	const text = range.toString();
	const lead = text.length - text.trimStart().length;
	const trail = text.length - text.trimEnd().length;
	const quote = text.replace(/\s+/g, " ").trim();
	if (!quote) return null;
	const blockOf = (node: Node): Element =>
		pickable((node.nodeType === 3 ? node.parentElement : node) as Element | null) ?? document.body;
	const first = blockOf(range.startContainer);
	// The text before the quote and after it starts at the quote: the spaces of the selection are not part of it.
	const before = document.createRange();
	before.selectNodeContents(first);
	before.setEnd(range.startContainer, range.startOffset - lead);
	const after = document.createRange();
	after.selectNodeContents(blockOf(range.endContainer));
	after.setStart(range.endContainer, range.endOffset - trail);
	const fold = (r: Range): string => r.toString().replace(/\s+/g, " ");
	return {
		quote,
		prefix: fold(before).slice(-32),
		suffix: fold(after).slice(0, 32),
		element: locate(first),
	};
}

function outline(el: Element | null): void {
	const target = on ? (pickable(el) as HTMLElement | null) : null;
	if (outlined?.el === target) return;
	if (outlined) {
		outlined.el.style.outline = outlined.outline;
		outlined.el.style.outlineOffset = outlined.offset;
		outlined = null;
	}
	if (!target) return;
	outlined = { el: target, outline: target.style.outline, offset: target.style.outlineOffset };
	target.style.outline = "2px dashed Highlight";
	target.style.outlineOffset = "2px";
}

/** Draws one pin for each place of the threads in the layer at the right margin, at the height of its anchor. Pins of one height go down one under the other. A resolved thread has no pin. */
function draw(): void {
	if (!layer) return;
	const doc = layer.host.ownerDocument;
	const parts: HTMLElement[] = [];
	// How many pins are at each height already.
	const taken = new Map<number, number>();
	pins.forEach((pin, i) => {
		const r = pin.state === "resolved" ? null : boxOf(pin.anchor);
		if (!r || (r.width === 0 && r.height === 0)) return;
		const b = doc.createElement("button");
		b.type = "button";
		b.className = `pin ${pin.state}`;
		b.dataset.id = pin.id;
		b.setAttribute("aria-label", `Comment ${i + 1}, ${pin.state}`);
		// The tip of the pin is 29 px under the top of its box: it sits on the top edge of the anchor.
		const at = Math.round(r.top + scrollY);
		const stack = taken.get(at) ?? 0;
		taken.set(at, stack + 1);
		b.style.top = `${at - 29 + stack * 26}px`;
		const glyph = doc.createElement("span");
		glyph.textContent = pin.state === "addressed" ? "✓" : String(i + 1);
		b.append(glyph);
		b.addEventListener("click", (e) => {
			e.stopPropagation();
			post("comment.focus", { comment: pin.id });
		});
		parts.push(b);
	});
	layer.replaceChildren(...(css ? [css] : []), ...parts);
}

/** Shows the pins, and tells the canvas viewer the box of each element that the page has. */
function setPins(list: Pin[]): void {
	pins = list;
	draw();
	const boxes: Record<string, { x: number; y: number; w: number; h: number }> = {};
	for (const pin of list) {
		const r = boxOf(pin.anchor);
		if (r) boxes[pin.id] = { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
	}
	post("comment.boxes", { boxes });
}

function mode(next: boolean): void {
	on = next;
	outline(null);
	const style = document.documentElement.style;
	if (next) {
		cursor = style.cursor;
		style.cursor = "crosshair";
		if (!layer) {
			const host = document.createElement("t-comment-pins");
			document.body.append(host);
			const root = host.attachShadow({ mode: "open" });
			css = document.createElement("style");
			css.textContent = STYLE;
			root.append(css);
			layer = root;
		}
		draw();
		return;
	}
	style.cursor = cursor;
	layer?.host.remove();
	layer = null;
}

/** The canvas viewer asks what is at a point of the board, in its pixels. A pick answers comment.pick, else comment.hit. */
function probe(d: Record<string, unknown>): void {
	const element = pickable(document.elementFromPoint(Number(d.x), Number(d.y)));
	if (d.pick === true) {
		if (element) post("comment.pick", { anchor: { element: locate(element) } });
	} else post("comment.hit", { box: element ? locate(element).box : undefined });
}

addEventListener(
	"pointerdown",
	(e) => {
		if (on) {
			down = [e.clientX, e.clientY];
			dragged = false;
		}
	},
	true,
);
addEventListener(
	"pointerup",
	(e) => {
		if (!on || !down) return;
		const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]) >= 4;
		down = null;
		const sel = moved ? getSelection() : null;
		if (!sel?.rangeCount || sel.isCollapsed) return;
		const a = textAnchor(sel.getRangeAt(0));
		if (a) {
			dragged = true;
			post("comment.pick", { anchor: a });
		}
	},
	true,
);
addEventListener(
	"click",
	(e) => {
		// A click on a pin goes to the pin. Any other click makes a pick, and the page does not get it.
		const host = layer?.host;
		if (!on || (host && e.composedPath().includes(host))) return;
		e.stopImmediatePropagation();
		e.preventDefault();
		if (dragged) {
			dragged = false;
			return;
		}
		const el = pickable(e.target instanceof Element ? e.target : null);
		if (el) post("comment.pick", { anchor: { element: locate(el) } });
	},
	true,
);
addEventListener(
	"pointerover",
	(e) => {
		if (on) outline(e.target instanceof Element ? e.target : null);
	},
	true,
);
addEventListener("pointerout", () => outline(null), true);
addEventListener("keydown", (e) => {
	// The default is prevented, so that the keys that a board forwards to the canvas viewer do not end Play.
	if (on && e.key === "Escape") {
		e.preventDefault();
		post("comment.key", { key: "Escape" });
	}
});
addEventListener("resize", draw);
