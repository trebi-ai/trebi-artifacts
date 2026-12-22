// The picker of comment mode. live.js and board.js load this chunk only when the host sends a
// comment event, so their own budgets stay small. In comment mode a click posts comment.pick
// with an element, or a pixel of a picture when the click is on one. A drag posts a region with
// the elements under it. A loupe shows the pixels of a picture under the pointer. The pins of
// the threads show in a layer that the styles of the page do not reach, at the place where the
// page finds each anchor again. A board answers the probes and the regions of its canvas
// viewer, and gives a copy of its DOM for a crop.
import type { Rect } from "../canvas/camera";
import type {
	Anchor,
	AnchorReport,
	ElementAnchor,
	ImageBox,
	ImagePoint,
	Pin,
} from "../runtime/protocol";
import type { ObjectFit } from "./image";
import { imageBox, imagePixel } from "./image";
import { Loupe } from "./loupe";
import { locate, measure, relocate } from "./relocate";
import { post } from "./sync";

export type PickModule = typeof import("./pick");

const STYLE = `
:host { position: absolute; top: 0; left: 0; width: 100%; z-index: 2147483647; pointer-events: none; }
.pin { position: absolute; right: 4px; width: 24px; height: 24px; box-sizing: border-box; padding: 0; border: 0; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: var(--t-primary, #2f6fe4); color: #fff; box-shadow: 0 0 0 2px var(--t-background, #fff); font: 700 12px/24px var(--t-font-sans, system-ui); text-align: center; cursor: pointer; pointer-events: auto; }
.pin span { display: block; transform: rotate(45deg); }
.pin.addressed { background: var(--t-muted-foreground, #6b7280); }
.pin:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.from { position: absolute; right: 32px; padding: 1px 6px; border-radius: 999px; background: var(--t-panel, #fff); color: var(--t-foreground, #333); box-shadow: 0 0 0 1px var(--t-border, #bbb); font: 11px/16px var(--t-font-sans, system-ui); white-space: nowrap; pointer-events: none; }
/* A thread of an older version that changed has a triangle and a dashed edge; one that a page must still find has a ring. */
.from.changed { border: 1px dashed var(--t-wait, #c98a00); }
.rb { position: absolute; z-index: 1; box-sizing: border-box; border: 2px dashed var(--t-wait, #e9a21a); border-radius: 4px; background: color-mix(in oklch, var(--t-wait, #e9a21a) 12%, transparent); pointer-events: none; }
`;

/** A pointer that moves this many pixels or more makes a drag, else a click. */
const DRAG_PX = 4;

let on = false;
let layer: ShadowRoot | null = null;
/** The style of the layer. It stays in the layer when the pins are drawn again. */
let css: HTMLStyleElement | null = null;
let pins: Pin[] = [];
let outlined: { el: HTMLElement; outline: string; offset: string } | null = null;
/** The gesture of the pointer: where it went down and on which element, and the box of the region while it drags. */
let down: { at: [number, number]; on: Element } | null = null;
let box: HTMLElement | null = null;
let dragged = false;
let loupe: Loupe | null = null;
/** The page sent its reports of the anchors: the host keeps the first ones. */
let reported = false;

/** The events of the host: the mode, the pins, and the probes and regions of the canvas viewer. */
export function onComment(name: string, data: unknown): void {
	const d = (data ?? {}) as Record<string, unknown>;
	if (name === "comment.mode") mode(d.on === true);
	else if (name === "comment.pins") setPins(Array.isArray(d.pins) ? (d.pins as Pin[]) : []);
	else if (name === "comment.focus") focusPin(d.comment);
	else if (name === "comment.probe") probe(d);
	else if (name === "comment.region") {
		// The box is in the pixels of the board. The picture is the one under its top left corner.
		const r = d.box as Rect | undefined;
		const c = r && { x: r.x - scrollX, y: r.y - scrollY, w: r.w, h: r.h };
		const img = c && pictureAt(c.x, c.y);
		const image = img && c ? imageOf(img, c) : null;
		post("comment.under", { under: r ? underBox(r) : [], ...(image ? { image } : {}) });
	} else if (name === "comment.snapshot") {
		// The copy keeps the state of the page, but not the picker: its outline goes first.
		outline(null);
		void import("./snapshot").then((m) => post("comment.snapshotted", m.domSnapshot(document)));
	}
}

/** The element of a pick: the element itself, or the nearest one up from it that is not an inline text span or has a data-oid. Null for the ground of the page: a comment points at a thing in it. */
function pickable(el: Element | null): Element | null {
	if (!el || el === document.documentElement || el === document.body) return null;
	for (let cur: Element | null = el; cur && cur !== document.body; cur = cur.parentElement)
		if (cur.hasAttribute("data-oid") || getComputedStyle(cur).display !== "inline") return cur;
	return el;
}

/** The rectangle of the place of an anchor in the viewport, at the element that the page finds again. A pin of a pixel sits on the pixel, and the rectangle of a pin of a region is the region. Null when the page has no such place. */
function boxOf(a: Anchor, hint?: Anchor): DOMRect | null {
	if (a.region)
		return new DOMRect(a.region.x - scrollX, a.region.y - scrollY, a.region.w, a.region.h);
	if (a.point) {
		const r = (relocate(document, a, hint) as HTMLElement | null)?.getBoundingClientRect();
		return r?.width
			? new DOMRect(r.left + a.point.fx * r.width, r.top + a.point.fy * r.height, 1, 1)
			: null;
	}
	const r = relocate(document, a, hint);
	return r instanceof Range ? r.getBoundingClientRect() : (r?.getBoundingClientRect() ?? null);
}

/** Scrolls the page to the pin of a comment and gives the pin the focus. A click on a card of the tray asks for it. */
function focusPin(id: unknown): void {
	const b =
		layer &&
		[...layer.querySelectorAll<HTMLButtonElement>(".pin")].find((p) => p.dataset.id === id);
	if (!b) return;
	b.focus({ preventScroll: true });
	b.scrollIntoView({ block: "center" });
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

/** Shows the loupe at the pointer over the pixel of a picture. The loupe is made at its first use. */
function showLoupe(
	img: HTMLImageElement,
	at: { x: number; y: number },
	px: ImagePoint,
	zoom: number,
): void {
	if (!loupe) loupe = new Loupe(document);
	loupe.show(img, at, px, zoom);
}

/** The picture under a point of the viewport, when the point is on one. */
function pictureAt(x: number, y: number): HTMLImageElement | null {
	const el = document.elementFromPoint(x, y);
	return el instanceof HTMLImageElement ? el : null;
}

/** The pixel of the picture under the point of the viewport, in the natural size of the picture. Null on the letterbox, or when the picture has no size. */
function pixel(img: HTMLImageElement, at: { x: number; y: number }): ImagePoint | null {
	if (!img.naturalWidth || !img.naturalHeight) return null;
	const r = img.getBoundingClientRect();
	const s = getComputedStyle(img);
	return imagePixel(
		{ x: r.left, y: r.top, w: r.width, h: r.height },
		{ w: img.naturalWidth, h: img.naturalHeight },
		s.objectFit as ObjectFit,
		s.objectPosition,
		at,
	);
}

/** Where the picture is: its path in the bundle when the page loads it from the folder of its link, else its URL. */
function placeOf(img: HTMLImageElement): { path?: string; src?: string } {
	const base = new URL(location.href);
	const src = new URL(img.currentSrc);
	const dir = base.pathname.split("/").slice(0, 3).join("/");
	if (src.origin === base.origin && src.pathname.startsWith(`${dir}/`))
		return { path: decodeURIComponent(src.pathname.slice(dir.length + 1)) };
	return { src: img.currentSrc };
}

/** The region of the picture, in the coordinates of the viewport, as natural pixels. Null when it meets no pixel. */
function imageOf(img: HTMLImageElement, region: Rect): ImageBox | null {
	if (!img.naturalWidth || !img.naturalHeight) return null;
	const r = img.getBoundingClientRect();
	const s = getComputedStyle(img);
	const box = imageBox(
		{ x: r.left, y: r.top, w: r.width, h: r.height },
		{ w: img.naturalWidth, h: img.naturalHeight },
		s.objectFit as ObjectFit,
		s.objectPosition,
		region,
	);
	return box
		? {
				...placeOf(img),
				natural: { w: img.naturalWidth, h: img.naturalHeight },
				box: { x: box.x, y: box.y, w: box.w, h: box.h },
			}
		: null;
}

/** The anchor of a click on a picture: the pixel and the picture as its element. Null on the letterbox, or when the picture has no size. The anchor has no viewport: the caller adds it. */
function pointAnchor(img: HTMLImageElement, at: { x: number; y: number }): Anchor | null {
	const px = pixel(img, at);
	return px ? { point: { ...px, ...placeOf(img) }, element: locate(img) } : null;
}

/** True when the page can show a state that its file does not show: it has a script of its own, or an element of the library. */
const live = (): boolean =>
	!!document.querySelector('script:not([src^="/_t/"])') ||
	[...document.body.getElementsByTagName("*")].some(
		(e) => e.localName.startsWith("t-") && !e.hasAttribute("data-comment-ui"),
	);

/** The elements under a region, in the pixels of the document: those that are fully in it and whose parent is not, at most 8, in the order of the document. */
function underBox(r: Rect): ElementAnchor[] {
	const x = r.x - scrollX;
	const y = r.y - scrollY;
	const inside = (e: Element): boolean => {
		const q = e.getBoundingClientRect();
		return (
			q.width > 0 &&
			q.height > 0 &&
			q.left >= x &&
			q.top >= y &&
			q.right <= x + r.w &&
			q.bottom <= y + r.h
		);
	};
	const out: ElementAnchor[] = [];
	for (const el of document.body.querySelectorAll("*")) {
		if (
			el.closest("[data-comment-ui]") ||
			!inside(el) ||
			(el.parentElement && inside(el.parentElement))
		)
			continue;
		out.push(locate(el));
		if (out.length === 8) break;
	}
	return out;
}

/** The anchor of a region of the page: the box in its pixels, the picture at the start of the drag, and the elements under it. */
function regionAnchor(r: Rect, img: HTMLImageElement | null): Anchor {
	const image = img ? imageOf(img, { x: r.x - scrollX, y: r.y - scrollY, w: r.w, h: r.h }) : null;
	return {
		region: { x: r.x, y: r.y, w: r.w, h: r.h },
		...(image ? { image } : {}),
		under: underBox(r),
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

/** A box of the region of an anchor, in the pixels of the document. */
function regionMark(doc: Document, r: Rect): HTMLElement {
	const mark = doc.createElement("div");
	mark.className = "rb";
	mark.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
	return mark;
}

/** Draws one pin for each place of the threads in the layer at the right margin, at the height of its anchor. Pins of one height go down one under the other. A pin of a region sits at the top right corner of the region, and the region shows when the pin has the focus. A resolved thread, and a thread whose anchor is missing in this version, has no pin. A thread of an older version has a tag with its version: a triangle and a dashed edge when its anchor changed, a ring while a page must still find it. */
function draw(): void {
	if (!layer) return;
	const doc = layer.host.ownerDocument;
	const parts: HTMLElement[] = [];
	// How many pins are at each height already.
	const taken = new Map<number, number>();
	pins.forEach((pin, i) => {
		const status = pin.match?.status;
		if (pin.state === "resolved" || status === "missing") return;
		const r = boxOf(pin.anchor, pin.match?.anchor);
		if (!r || (r.width === 0 && r.height === 0)) return;
		const num = pin.num ?? i + 1;
		const changed = status === "changed";
		const from = pin.match && pin.match.version !== pin.n ? `from v${pin.n}` : "";
		const b = doc.createElement("button");
		b.type = "button";
		b.className = `pin ${pin.state}`;
		b.dataset.id = pin.id;
		b.setAttribute(
			"aria-label",
			`Comment ${num}, ${pin.state}${changed ? ", changed" : ""}${from ? `, ${from}` : ""}`,
		);
		// The tip of the pin is 29 px under the top of its box: it sits on the top edge of the anchor.
		const at = Math.round(r.top + scrollY);
		const stack = taken.get(at) ?? 0;
		taken.set(at, stack + 1);
		const top = at - 29 + stack * 26;
		b.style.top = `${top}px`;
		if (pin.anchor.region) {
			b.style.left = `${Math.round(r.right + scrollX)}px`;
			b.style.right = "auto";
			const mark = regionMark(doc, pin.anchor.region);
			b.addEventListener("focus", () => layer?.append(mark));
			b.addEventListener("blur", () => mark.remove());
		}
		if (from) {
			const tag = doc.createElement("span");
			tag.className = `from${changed ? " changed" : ""}`;
			tag.textContent = `${changed ? "▲ " : status === "pending" ? "○ " : ""}${from}`;
			tag.style.top = `${top + 4}px`;
			parts.push(tag);
		}
		const glyph = doc.createElement("span");
		glyph.textContent = pin.state === "addressed" ? "✓" : String(num);
		b.append(glyph);
		b.addEventListener("click", (e) => {
			e.stopPropagation();
			post("comment.focus", { comment: pin.id });
		});
		parts.push(b);
	});
	layer.replaceChildren(...(css ? [css] : []), ...parts);
}

/** Shows the pins, tells the canvas viewer the box of each element that the page has, and sends the reports of the anchors that need a measure. The reports go one time for each load of the page: the host keeps the first. */
function setPins(list: Pin[]): void {
	pins = list;
	draw();
	const boxes: Record<string, { x: number; y: number; w: number; h: number }> = {};
	const reports: AnchorReport[] = [];
	for (const pin of list) {
		const r = boxOf(pin.anchor, pin.match?.anchor);
		if (r) boxes[pin.id] = { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
		const report = measure(document, pin.anchor, pin.match, innerWidth);
		if (report) reports.push({ ...report, comment_id: pin.id });
	}
	post("comment.boxes", { boxes });
	if (reports.length > 0 && !reported) {
		reported = true;
		post("comment.anchored", { reports });
	}
}

function mode(next: boolean): void {
	on = next;
	outline(null);
	if (next) {
		if (!layer) {
			const host = document.createElement("t-comment-pins");
			host.setAttribute("data-comment-ui", "");
			// A child of the host is in the document, so its style sets the cursor of each element of the page.
			const cursor = document.createElement("style");
			cursor.textContent = "* { cursor: crosshair !important; }";
			host.append(cursor);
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
	loupe?.hide();
	box?.remove();
	box = null;
	layer?.host.remove();
	layer = null;
}

/** The canvas viewer asks what is at a point of the board, in its pixels. A pick answers comment.pick with a pixel or an element, else comment.hit. The loupe shows the pixel under the pointer of a picture, and keeps its size on the screen at the zoom of the canvas. */
function probe(d: Record<string, unknown>): void {
	const at = { x: Number(d.x), y: Number(d.y) };
	const target = document.elementFromPoint(at.x, at.y);
	const element = pickable(target);
	const img = target instanceof HTMLImageElement ? target : null;
	const px = img ? pixel(img, at) : null;
	if (px) showLoupe(img as HTMLImageElement, at, px, Number(d.zoom) || 1);
	else loupe?.hide();
	if (d.pick !== true) {
		post("comment.hit", { box: element ? locate(element).box : undefined });
		return;
	}
	const a = (img && pointAnchor(img, at)) || (element ? { element: locate(element) } : null);
	if (a) post("comment.pick", { anchor: a });
}

addEventListener(
	"pointerdown",
	(e) => {
		if (on && e.target instanceof Element) {
			down = { at: [e.clientX, e.clientY], on: e.target };
			dragged = false;
		}
	},
	true,
);
addEventListener(
	"pointermove",
	(e) => {
		if (!on || !layer) return;
		// The loupe follows the pointer over a picture, and goes when the pointer is on none.
		const img = e.target instanceof HTMLImageElement ? e.target : null;
		const px = img ? pixel(img, e) : null;
		if (px) showLoupe(img as HTMLImageElement, e, px, 1);
		else loupe?.hide();
		// A move of the pointer makes the box of the region.
		if (!down || (!box && Math.hypot(e.clientX - down.at[0], e.clientY - down.at[1]) < DRAG_PX))
			return;
		const [x0, y0] = down.at;
		box ??= layer.appendChild(regionMark(document, { x: 0, y: 0, w: 0, h: 0 }));
		box.style.cssText = `left:${Math.min(x0, e.clientX) + scrollX}px;top:${Math.min(y0, e.clientY) + scrollY}px;width:${Math.abs(e.clientX - x0)}px;height:${Math.abs(e.clientY - y0)}px`;
	},
	true,
);
addEventListener(
	"pointerup",
	(e) => {
		if (!on || !down) return;
		const from = down;
		down = null;
		box?.remove();
		box = null;
		const moved = Math.hypot(e.clientX - from.at[0], e.clientY - from.at[1]) >= DRAG_PX;
		const sel = moved ? getSelection() : null;
		const a = sel?.rangeCount && !sel.isCollapsed ? textAnchor(sel.getRangeAt(0)) : null;
		if (!moved && !a) return;
		dragged = true;
		const viewport = { w: innerWidth, h: innerHeight };
		const img = from.on instanceof HTMLImageElement ? from.on : null;
		const r = {
			x: Math.round(Math.min(from.at[0], e.clientX) + scrollX),
			y: Math.round(Math.min(from.at[1], e.clientY) + scrollY),
			w: Math.round(Math.abs(e.clientX - from.at[0])),
			h: Math.round(Math.abs(e.clientY - from.at[1])),
		};
		// A drag that selects text is a text anchor. Any other drag is a region.
		const anchor = a ? { ...a, viewport } : regionAnchor(r, img);
		post("comment.pick", { anchor, live: live() });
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
		const target = e.target instanceof Element ? e.target : null;
		const el = pickable(target);
		if (!el) return;
		// A click on a pixel of a picture points at the pixel. Any other click points at the element.
		const img = target instanceof HTMLImageElement ? target : null;
		const anchor = (img && pointAnchor(img, e)) || { element: locate(el) };
		post("comment.pick", {
			anchor: { ...anchor, viewport: { w: innerWidth, h: innerHeight } },
			live: live(),
		});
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
addEventListener(
	"pointerout",
	() => {
		outline(null);
		loupe?.hide();
	},
	true,
);
addEventListener("keydown", (e) => {
	// The default is prevented, so that the keys that a board forwards to the canvas viewer do not end Play.
	if (on && e.key === "Escape") {
		e.preventDefault();
		loupe?.hide();
		post("comment.key", { key: "Escape" });
	}
});
addEventListener("resize", draw);
