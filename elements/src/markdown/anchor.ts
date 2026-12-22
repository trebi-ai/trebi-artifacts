import type { Anchor, AnchorMatch } from "../runtime/protocol";

const BLOCKS = "p,li,h1,h2,h3,h4,h5,h6,td,th,blockquote,pre,figcaption,div,summary";
// Characters that Markdown source has and the rendered text does not.
const MARKUP = /[*_`~]/g;

interface Run {
	node: Text;
	start: number;
}

/**
 * The text of a rendered document, with the map from an offset to a text node. Text inside a
 * block element (a chart, a table) is not part of it. Blocks are apart by a line break.
 */
export class TextIndex {
	readonly text: string;
	readonly #runs: Run[] = [];

	constructor(private readonly root: ParentNode) {
		const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT, {
			acceptNode: (n) =>
				n.parentElement?.closest("[data-block]")
					? NodeFilter.FILTER_REJECT
					: NodeFilter.FILTER_ACCEPT,
		});
		let text = "";
		let last: Element | null = null;
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			const block = n.parentElement?.closest(BLOCKS) ?? null;
			if (last && block !== last) text += "\n";
			last = block;
			this.#runs.push({ node: n as Text, start: text.length });
			text += n.textContent ?? "";
		}
		this.text = text;
	}

	/** The range of the anchor quote in the text, or null. A prefix or suffix picks one of equal quotes. */
	find(a: Anchor): [number, number] | null {
		if (!a.quote) return null;
		const quote = this.text.includes(a.quote) ? a.quote : a.quote.replace(MARKUP, "");
		if (!quote) return null;
		let best: [number, number] | null = null;
		let score = -1;
		for (let at = this.text.indexOf(quote); at >= 0; at = this.text.indexOf(quote, at + 1)) {
			const end = at + quote.length;
			const s =
				(a.prefix && this.text.slice(0, at).endsWith(a.prefix.replace(MARKUP, "")) ? 1 : 0) +
				(a.suffix && this.text.slice(end).startsWith(a.suffix.replace(MARKUP, "")) ? 1 : 0);
			if (s > score) {
				best = [at, end];
				score = s;
			}
			if (s === (a.prefix ? 1 : 0) + (a.suffix ? 1 : 0)) break;
		}
		return best;
	}

	/** The offset of a point of a range in the text. A point in a text node is exact. A point in an element is the start of the first text node at or after it. */
	offsetAt(node: Node, offset: number): number {
		const run = this.#runs.find((r) => r.node === node);
		if (run) return run.start + offset;
		const r = document.createRange();
		r.setStart(this.root as Node, 0);
		for (const run of this.#runs) {
			r.setEnd(run.node, 0);
			if (r.comparePoint(node, offset) <= 0) return run.start;
		}
		return this.text.length;
	}

	/** Wraps the range in `mark` elements, one for each text node, with the state of the comment. It returns them. */
	mark(range: [number, number], id: string, state: string): HTMLElement[] {
		const [from, to] = range;
		const marks: HTMLElement[] = [];
		// Go backwards, so that a split does not move the runs that are still to do.
		for (const run of [...this.#runs].reverse()) {
			const len = run.node.length;
			const a = Math.max(from, run.start) - run.start;
			const b = Math.min(to, run.start + len) - run.start;
			if (a >= b) continue;
			const r = document.createRange();
			r.setStart(run.node, a);
			r.setEnd(run.node, b);
			const m = document.createElement("mark");
			m.setAttribute("part", "anchor");
			m.setAttribute("data-comment", id);
			m.dataset.state = state;
			r.surroundContents(m);
			marks.unshift(m);
		}
		return marks;
	}
}

/**
 * The text anchor of a selection of a rendered document: the quote, the 32 characters before and
 * after it in the text of the document, and the block when the range is in one. `text` is the
 * text of the selection. A range that points outside the root, as WebKit does for a selection in
 * a shadow root, gives the first place of that text. Null when the selection has no text.
 */
export function quoteAnchor(root: ParentNode, range: Range, text: string): Anchor | null {
	const index = new TextIndex(root);
	const quote = text.replace(/\s+/g, " ").trim();
	if (!quote) return null;
	// The offsets of the quote in the text: those of the range when it is in the root, else its first place.
	const node = root as Node;
	const inside = node.contains(range.startContainer) && node.contains(range.endContainer);
	const at = inside
		? ([
				index.offsetAt(range.startContainer, range.startOffset),
				index.offsetAt(range.endContainer, range.endOffset),
			] as [number, number])
		: index.find({ quote });
	const raw = at && at[1] > at[0] ? index.text.slice(at[0], at[1]) : "";
	if (!raw.trim()) return { quote };
	const start = (at as [number, number])[0] + raw.length - raw.trimStart().length;
	const end = start + raw.trim().length;
	const first = (
		range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer
	) as Element | null;
	const block = inside ? first?.closest("[data-block]")?.getAttribute("data-block") : undefined;
	return {
		quote: raw.trim(),
		// The text around the quote stays in its block: the index sets a line break between blocks.
		prefix: index.text
			.slice(Math.max(0, start - 32), start)
			.split("\n")
			.pop(),
		suffix: index.text.slice(end, end + 32).split("\n")[0],
		...(block ? { block } : {}),
	};
}

/** Puts the open comments on a rendered document. A resolved comment shows nothing, and a comment whose anchor is missing in this version shows nothing too. A comment of an older version marks the place that its match names. */
export class Highlights {
	constructor(private readonly root: ParentNode) {}

	apply(
		comments: {
			id: string;
			anchor: Anchor;
			state: string;
			orphaned?: boolean;
			match?: AnchorMatch;
		}[],
	): void {
		this.clear();
		const live = comments
			.filter((c) => c.state !== "resolved" && !c.orphaned && c.match?.status !== "missing")
			.map((c) => ({ ...c, at: c.match?.anchor ?? c.anchor }));
		for (const c of live) {
			if (c.at.block && !c.at.quote) {
				const block = this.root.querySelector(`[data-block="${CSS.escape(c.at.block)}"]`);
				block?.setAttribute("data-commented", c.id);
				// A block with other text than in the version of the comment keeps a dashed outline.
				if (c.match?.status === "changed") block?.setAttribute("data-changed", "");
			}
		}
		// One index for all quotes would go stale after the first split. Rebuild it for each.
		for (const c of live) {
			if (!c.at.quote) continue;
			const index = new TextIndex(this.root);
			const range = index.find(c.at);
			if (range) index.mark(range, c.id, c.state);
		}
	}

	clear(): void {
		for (const el of Array.from(this.root.querySelectorAll("[data-commented]"))) {
			el.removeAttribute("data-commented");
			el.removeAttribute("data-changed");
		}
		for (const m of Array.from(this.root.querySelectorAll("mark[data-comment]"))) {
			m.replaceWith(...Array.from(m.childNodes));
		}
		(this.root as Node).normalize();
	}
}
