// The match of an anchor of an older version on the page that shows a newer version. It is the
// twin of the Go Relocator, on the live DOM. A pin brings the anchor of its thread, the locator
// that its stored row found, and the row itself. The page measures the place and reports it.
import type {
	Anchor,
	AnchorMatch,
	AnchorReport,
	AnchorStatus,
	Box,
	ElementAnchor,
} from "../runtime/protocol";

/** The tolerance of the box of an element, in pixels on each edge. */
const BOX_PX = 2;
/** The length of the text excerpt of an element. */
const EXCERPT = 80;
/** A step of a path: a lower-case tag name, with a place from 1. */
const STEP = /^([a-z][a-z0-9-]*)(?::nth-of-type\((\d+)\))?$/;

/** True when the host adds a node to the page: a script of the library, or the layer of the pins. A path skips them. */
const added = (el: Element): boolean =>
	el.localName === "t-comment-pins" ||
	el.localName === "t-comment-loupe" ||
	(el.localName === "script" && (el.getAttribute("src") ?? "").startsWith("/_t/"));

const fold = (s: string): string => s.replace(/\s+/g, " ").trim();

/** The children of a parent that have a tag, with the nodes that the host adds left out. */
const ofTag = (parent: Element, tag: string): Element[] =>
	[...parent.children].filter((c) => !added(c) && c.localName === tag);

/** The anchor of an element: its data-oid, its id, its path, its tag, an excerpt of its text, and its box in pixels of the document. The path has its steps from body joined by " > ". A step is the tag name, with ":nth-of-type(k)" when the parent has more than one child of that tag. */
export function locate(el: Element): ElementAnchor {
	const r = el.getBoundingClientRect();
	const oid = el.getAttribute("data-oid");
	const steps: string[] = [];
	for (
		let cur: Element | null = el;
		cur?.parentElement && cur.parentElement !== document.documentElement;
		cur = cur.parentElement
	) {
		const same = ofTag(cur.parentElement, cur.localName);
		steps.unshift(
			same.length > 1 ? `${cur.localName}:nth-of-type(${same.indexOf(cur) + 1})` : cur.localName,
		);
	}
	return {
		...(oid ? { oid } : {}),
		...(el.id ? { id: el.id } : {}),
		path: steps.join(" > "),
		tag: el.localName,
		text: fold(el.textContent ?? "").slice(0, EXCERPT),
		box: {
			x: Math.round(r.left + scrollX),
			y: Math.round(r.top + scrollY),
			w: Math.round(r.width),
			h: Math.round(r.height),
		},
	};
}

/** The element at a path from the children of body. Null when a step does not parse, or names no element. */
export function byPath(p: string): Element | null {
	if (!p) return null;
	let cur: Element | null = document.body;
	for (const step of p.split(" > ")) {
		const m = STEP.exec(step);
		if (!m || !cur) return null;
		const nth = Number(m[2] ?? 0);
		if (m[2] !== undefined && nth < 1) return null;
		// A step with no place is the first child of that tag.
		cur = ofTag(cur, m[1] as string)[nth ? nth - 1 : 0] ?? null;
	}
	return cur;
}

/** The element that e points at: by its data-oid (one element only), its id, its path (the tag must agree), then its text (one element of that tag with that text). Null when the page has none. */
export function find(e: ElementAnchor): Element | null {
	if (e.oid) {
		const all = document.querySelectorAll(`[data-oid="${CSS.escape(e.oid)}"]`);
		if (all.length === 1) return all[0] ?? null;
	}
	if (e.id) {
		const byId = document.querySelector(`#${CSS.escape(e.id)}`);
		if (byId) return byId;
	}
	const byName = e.path ? byPath(e.path) : null;
	if (byName && byName.localName === e.tag) return byName;
	if (e.text && e.tag) {
		const same = [...document.getElementsByTagName(e.tag)].filter(
			(el) => !added(el) && fold(el.textContent ?? "").slice(0, EXCERPT) === e.text,
		);
		if (same.length === 1) return same[0] ?? null;
	}
	return null;
}

/** The text of a scope with its spaces folded, and the place of each character in a text node. */
class Folded {
	readonly text = "";
	readonly #nodes: Text[] = [];
	/** For each character of the text: its node and the offset in it. */
	readonly #at: [number, number][] = [];

	constructor(scope: ParentNode) {
		const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
		let space = false;
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			this.#nodes.push(n as Text);
			const raw = n.textContent ?? "";
			for (let i = 0; i < raw.length; i++) {
				// Each run of spaces is one space.
				if (/\s/.test(raw.charAt(i))) {
					if (space) continue;
					space = true;
					this.text += " ";
				} else {
					space = false;
					this.text += raw.charAt(i);
				}
				this.#at.push([this.#nodes.length - 1, i]);
			}
		}
	}

	/** The range of the quote of an anchor. A prefix or a suffix picks one of equal quotes. Null when the text does not hold the quote. */
	range(a: Anchor): Range | null {
		const q = fold(a.quote ?? "");
		if (!q) return null;
		let best: [number, number] | null = null;
		let score = -1;
		for (let at = this.text.indexOf(q); at >= 0; at = this.text.indexOf(q, at + 1)) {
			const s =
				(a.prefix && this.text.slice(0, at).trimEnd().endsWith(a.prefix) ? 1 : 0) +
				(a.suffix &&
				this.text
					.slice(at + q.length)
					.trimStart()
					.startsWith(a.suffix)
					? 1
					: 0);
			if (s > score) {
				best = [at, at + q.length];
				score = s;
			}
		}
		const from = best && this.#at[best[0]];
		const to = best && this.#at[best[1] - 1];
		if (!from || !to) return null;
		const r = document.createRange();
		r.setStart(this.#nodes[from[0]] as Text, from[1]);
		r.setEnd(this.#nodes[to[0]] as Text, to[1] + 1);
		return r;
	}
}

/** The place of an anchor in the page: the element of an element anchor or of the picture of a pixel, or the range of a quote in its block, else in the body. `hint` is the locator that a stored row found: the page tries it first. Null when the page has no such place. */
export function relocate(root: ParentNode, a: Anchor, hint?: Anchor): Element | Range | null {
	const el = (e: ElementAnchor, h?: ElementAnchor): Element | null => (h && find(h)) || find(e);
	if (a.point) return a.element ? el(a.element, hint?.element) : null;
	if (a.quote) {
		const block = a.element ? el(a.element, hint?.element) : null;
		if (block) {
			const r = new Folded(block).range(a);
			if (r) return r;
		}
		return new Folded(root).range(a);
	}
	return a.element ? el(a.element, hint?.element) : null;
}

/** A region by the elements under it: all found are same, some found or a text that differs is changed, and none is missing. A region on a picture, or with no element under it, is there. */
function region(
	a: Anchor,
	m: AnchorMatch,
	out: (status: AnchorStatus, changes: string[], at?: Anchor) => AnchorReport,
): AnchorReport | null {
	const rows = a.under ?? [];
	if (a.image || rows.length === 0) return m.status === "pending" ? out("same", []) : null;
	const under = rows.map((u, i) => {
		const h = m.anchor?.under?.[i];
		const found = (h && find(h)) || find(u);
		return found ? locate(found) : null;
	});
	const found = under.filter(Boolean).length;
	if (!found) return m.status === "pending" ? out("missing", []) : null;
	if (m.status !== "pending") return null;
	const changed =
		found < rows.length || under.some((e, i) => e && rows[i]?.text && e.text !== rows[i].text);
	return out(changed ? "changed" : "same", [], {
		...a,
		under: under.map((e, i) => e ?? rows[i]) as ElementAnchor[],
	});
}

/** Measures the place of the anchor of a pin and gives the report for the host. A pending row needs the status of the page. A row from the source needs its box, when the page has the width of the frame at the comment. A row from the layout, and a missing row, have nothing to report. The caller sets the id of the comment. */
export function measure(
	root: ParentNode,
	a: Anchor,
	m: AnchorMatch | undefined,
	viewport: number,
): AnchorReport | null {
	if (!m || m.status === "missing" || m.check === "layout") return null;
	const out = (status: AnchorStatus, changes: string[], at: Anchor = a): AnchorReport => ({
		comment_id: "",
		status,
		anchor: at,
		...(changes.length ? { changes } : {}),
	});
	const moved = (x: Box, y: Box): boolean =>
		Math.abs(x.x - y.x) > BOX_PX ||
		Math.abs(x.y - y.y) > BOX_PX ||
		Math.abs(x.w - y.w) > BOX_PX ||
		Math.abs(x.h - y.h) > BOX_PX;
	// The box of a page counts only at the width of the frame at the comment. A board has one size.
	const boxed = a.viewport === undefined || a.viewport.w === viewport;
	if (a.region) return region(a, m, out);
	const place = relocate(root, a, m.anchor);
	if (!place) return m.status === "pending" ? out("missing", []) : null;
	// The picture of a pixel must keep its natural size. A picture that is not loaded, or that did
	// not load, has no size and says nothing.
	if (
		a.point &&
		place instanceof HTMLImageElement &&
		place.naturalWidth > 0 &&
		place.naturalHeight > 0 &&
		(place.naturalWidth !== a.point.natural.w || place.naturalHeight !== a.point.natural.h)
	)
		return out("missing", []);
	if (!(place instanceof Element)) return m.status === "pending" ? out("same", []) : null;
	const at: Anchor = { ...a, element: locate(place) };
	const origin = a.element?.box;
	const boxMoved = !!origin && boxed && moved(origin, at.element?.box as Box);
	if (m.status !== "pending")
		return origin && boxed
			? out(
					boxMoved ? "changed" : m.status,
					[...(m.changes ?? []), ...(boxMoved ? ["box"] : [])],
					at,
				)
			: null;
	const changes = [
		...(a.element?.text && at.element?.text !== a.element.text ? ["text"] : []),
		...(boxMoved ? ["box"] : []),
	];
	return out(changes.length ? "changed" : "same", changes, at);
}
