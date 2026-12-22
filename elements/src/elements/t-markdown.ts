import { Highlights, quoteAnchor } from "../markdown/anchor";
import type { Piece } from "../markdown/markdown";
import type { Anchor, BlockImage, Change, CommentRecord } from "../runtime/protocol";
import { messageOf, type State, TElement } from "./base";
import { isSnapshottable, settled } from "./snapshot";

const STYLE = `
:host { display: block; line-height: 1.54; }
[part="content"] { display: flex; flex-direction: column; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
[part="content"] > * { margin: 0; }
h1 { font-size: 20px; font-weight: 600; line-height: 28px; letter-spacing: -0.3px; }
h2, h3 { font-size: 15px; font-weight: 600; line-height: 22px; }
h4, h5, h6 { font-size: 13px; font-weight: 600; }
strong, b { font-weight: 600; }
ul, ol { padding-left: 16px; }
a { color: var(--t-primary); text-underline-offset: 2px; }
code { font: 12px var(--t-font-mono); }
pre { overflow: auto; background: var(--t-muted); border-radius: 6px; padding: 8px; font: 12px/16px var(--t-font-mono); }
blockquote { background: var(--t-muted); border-radius: 6px; padding: 8px 12px; color: var(--t-muted-foreground); }
blockquote > :first-child { margin-top: 0; }
blockquote > :last-child { margin-bottom: 0; }
hr { border: 0; border-top: 1px solid var(--t-border); width: 100%; }
img { max-width: 100%; height: auto; border-radius: 6px; }
[part="table"] { overflow-x: auto; }
table { width: max-content; min-width: 100%; border-collapse: collapse; font-size: 12px; line-height: 16px; }
th, td { border: 1px solid var(--t-border); padding: 4px 8px; text-align: left; vertical-align: top; }
th { background: var(--t-muted); font-weight: 500; }
mark[part="anchor"] { background: color-mix(in oklch, var(--t-wait) 25%, transparent); color: inherit; border-radius: 3px; cursor: pointer; }
mark[part="anchor"][data-state="pending"] { text-decoration: underline dashed; text-underline-offset: 3px; }
t-chart[data-block], t-kpi[data-block], t-bars[data-block], t-ask[data-block] { border: 1px solid var(--t-border); border-radius: 10px; padding: 12px 14px; }
[data-block] { scroll-margin-top: 16px; }
[part="kpi-row"] { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
[data-commented] { outline: 2px solid color-mix(in oklch, var(--t-wait) 55%, transparent); outline-offset: 2px; }
[data-commented][data-changed] { outline-style: dashed; }
slot[hidden], [part="state"][hidden] { display: none !important; }
[part="block-error"] { border: 1px solid var(--t-fail); border-radius: 8px; padding: 10px 12px; font-size: 13px; color: var(--t-fail); }
`;

/** A block of the last draw: a fenced block, or one top-level node of the Markdown HTML. */
interface Drawn {
	/** The key of the alignment: the id of a fenced block, or a hash of the content. */
	key: string;
	piece: Piece;
	/** The live node. */
	node: Element;
	/** The HTML of the node of a Markdown block at its draw, before the comment marks. */
	html: string;
}

/** A run of blocks that share one top-level node: two or more t-kpi blocks in a row. */
interface Unit {
	at: number;
	count: number;
	row: boolean;
}

/** The first block in the viewport, with its offset: the place of the reader. */
interface Place {
	el: Element;
	top: number;
}

/** The word for a block that has no heading at or before it, by tag name. */
const WORDS: Record<string, string> = {
	P: "Paragraph",
	UL: "List",
	OL: "List",
	DL: "List",
	TABLE: "Table",
	BLOCKQUOTE: "Quote",
	PRE: "Code",
	IMG: "Image",
	HR: "Rule",
	H1: "Heading",
	H2: "Heading",
	H3: "Heading",
	H4: "Heading",
	H5: "Heading",
	H6: "Heading",
	"T-CHART": "Chart",
	"T-KPI": "KPI",
	"T-TABLE": "Table",
	"T-CARD": "Card",
	"T-BARS": "Bars",
	"T-FORM": "Form",
	"T-ASK": "Ask",
	"T-BUTTON": "Button",
	"T-PARAM": "Filter",
	"T-QUERY": "Query",
	"T-DATASET": "Dataset",
};

/** A short hash of a text, for the keys of the alignment. */
function hash(text: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
	return `${text.length.toString(36)}${h.toString(36)}`;
}

function sameAttrs(a: Record<string, string>, b: Record<string, string>): boolean {
	const keys = Object.keys(a);
	return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

/** Whether two aligned blocks show the same thing. */
function same(a: Drawn, b: Drawn): boolean {
	const p = a.piece;
	const q = b.piece;
	if (p.kind !== q.kind) return false;
	if (p.kind === "html" && q.kind === "html") return a.html === b.html;
	if (p.kind === "element" && q.kind === "element")
		return p.name === q.name && p.id === q.id && p.text === q.text && sameAttrs(p.attrs, q.attrs);
	if (p.kind === "error" && q.kind === "error") return p.message === q.message;
	return false;
}

const isKpi = (b: Drawn | undefined): boolean =>
	b?.piece.kind === "element" && b.piece.name === "t-kpi";

/**
 * For each block of `next`, the index of the block of `prev` that has the same key, in order:
 * the longest common sequence of the keys. Null for a new block. A fenced block with an id
 * matches by its id, so a new body finds the same block.
 */
function align(prev: Drawn[], next: Drawn[]): (number | null)[] {
	const out: (number | null)[] = new Array(next.length).fill(null);
	// The blocks that are the same at the start and at the end need no table.
	let start = 0;
	while (start < prev.length && start < next.length && prev[start]?.key === next[start]?.key) {
		out[start] = start;
		start++;
	}
	let end = 0;
	while (
		end < prev.length - start &&
		end < next.length - start &&
		prev[prev.length - 1 - end]?.key === next[next.length - 1 - end]?.key
	) {
		out[next.length - 1 - end] = prev.length - 1 - end;
		end++;
	}
	// dp[i][j] is the length of the longest common sequence of prev[start + i..] and next[from + j..].
	const from = start;
	const n = prev.length - start - end;
	const m = next.length - end - from;
	const dp: number[][] = [];
	for (let i = 0; i <= n; i++) dp.push(new Array<number>(m + 1).fill(0));
	for (let i = n - 1; i >= 0; i--) {
		const row = dp[i] as number[];
		const below = dp[i + 1] as number[];
		for (let j = m - 1; j >= 0; j--) {
			row[j] =
				prev[start + i]?.key === next[from + j]?.key
					? (below[j + 1] as number) + 1
					: Math.max((below[j] as number) ?? 0, (row[j + 1] as number) ?? 0);
		}
	}
	// Pairs the old blocks of a gap with the new blocks of the same gap: a changed block.
	const pair = (i: number, j: number, endI: number, endJ: number) => {
		for (let k = 0; k < Math.min(endI - i, endJ - j); k++) out[from + j + k] = start + i + k;
	};
	let i = 0;
	let j = 0;
	while (i < n || j < m) {
		if (i < n && j < m && prev[start + i]?.key === next[from + j]?.key) {
			out[from + j] = start + i;
			i++;
			j++;
			continue;
		}
		const gi = i;
		const gj = j;
		// The walk stops at the next pair of the sequence, or at the end of a list.
		while (i < n && j < m && prev[start + i]?.key !== next[from + j]?.key) {
			if (((dp[i + 1] as number[])[j] as number) >= ((dp[i] as number[])[j + 1] as number)) i++;
			else j++;
		}
		// The rest of the other list is in the same gap.
		if (i >= n) j = m;
		if (j >= m) i = n;
		pair(gi, gj, i, j);
	}
	return out;
}

/**
 * Markdown with live blocks. The text comes from the markdown property, the src attribute
 * (a path next to the page), or a child script of type text/markdown. The HTML passes a
 * sanitizer. A fence ```t-chart #revenue with a JSON body makes <t-chart data-block="revenue">.
 *
 * With the comments capability, an open comment shows on its quote or its block. A click on a
 * comment, or on a block, sends the event comment.focus to the host.
 *
 * A child [data-prerender] (the text that the daemon renders) shows in place of the skeleton
 * until the Markdown is drawn.
 *
 * `patch` reads the text again and draws again only the blocks that changed.
 */
export class TMarkdown extends TElement {
	static observedAttributes = ["src"];

	#markdown: string | null = null;
	/** The text of the last draw. A patch that reads the same text has nothing to do. */
	#source: string | null = null;
	/** The blocks of the last draw. */
	#pieces: Drawn[] = [];
	#comments: CommentRecord[] = [];
	#commentsOn = false;
	#highlights: Highlights;
	#offChanged: (() => void) | null = null;
	readonly #slot: HTMLSlotElement;

	constructor() {
		super(STYLE);
		this.#highlights = new Highlights(this.content);
		this.content.addEventListener("click", (e) => this.#click(e));
		this.#slot = document.createElement("slot");
		this.shadow.append(this.#slot);
		this.#prerender(null);
	}

	get markdown(): string | null {
		return this.#markdown;
	}

	/** The Markdown text. It wins over src and over the child script. */
	set markdown(text: string | null) {
		this.#markdown = text;
		if (this.isConnected) this.schedule();
	}

	get comments(): CommentRecord[] {
		return this.#comments;
	}

	/** The comments to show. The capability sets them too. */
	set comments(list: CommentRecord[]) {
		this.#comments = list;
		this.#highlights.apply(list);
	}

	protected override show(state: State, message = ""): void {
		super.show(state, message);
		this.#prerender(state);
	}

	/** Shows the prerendered text while the element has no state yet or loads. */
	#prerender(state: State | null): void {
		const on =
			(state === null || state === "loading") &&
			this.querySelector(":scope > [data-prerender]") !== null;
		this.#slot.hidden = !on;
		this.status.hidden = on;
	}

	/**
	 * Waits until the Markdown is drawn and each block leaves the loading state. It resolves at
	 * the timeout too.
	 */
	async settled(timeoutMs = 10_000): Promise<void> {
		const end = Date.now() + timeoutMs;
		await settled(this, timeoutMs);
		// t-dataset and t-query have no state.
		const blocks = [...this.content.querySelectorAll("[data-block]")].filter(
			(el) => el.localName !== "t-dataset" && el.localName !== "t-query",
		);
		await Promise.all(blocks.map((el) => settled(el, Math.max(0, end - Date.now()))));
	}

	protected override disconnected(): void {
		this.#offChanged?.();
		this.#offChanged = null;
	}

	protected async load(gen: number): Promise<void> {
		this.show("loading");
		const text = await this.#text();
		if (!this.current(gen)) return;
		if (text.trim() === "") {
			this.#source = text;
			this.#pieces = [];
			this.show("empty", "No content");
			return;
		}
		const { MarkdownRenderer } = await import("../markdown/markdown");
		if (!this.current(gen)) return;
		this.#source = text;
		this.#pieces = this.#split(new MarkdownRenderer().render(text));
		this.content.replaceChildren(...this.#top(this.#pieces));
		this.show("ready");
		this.#highlights.apply(this.#comments);
		this.dispatchEvent(new Event("draw"));
		void this.#followComments(gen);
	}

	/**
	 * Reads the text again and draws again only the blocks that changed. The other blocks keep
	 * their nodes and their state, and the view stays at the same block. It gives the changes
	 * for the host, or null when the text is the same. `markdown` replaces the text first,
	 * with no new full draw.
	 */
	async patch(markdown?: string): Promise<Change[] | null> {
		if (markdown !== undefined) this.#markdown = markdown;
		const text = await this.#text({ fresh: true });
		if (text === this.#source) return null;
		const { MarkdownRenderer } = await import("../markdown/markdown");
		const next = this.#split(new MarkdownRenderer().render(text));
		this.#source = text;
		const prev = this.#pieces;
		const changes: Change[] = [];
		if (next.length === 0) {
			for (const b of prev)
				changes.push({ kind: "removed", label: this.#label(b.node, b.piece), target: "" });
			this.#pieces = [];
			this.content.replaceChildren();
			this.show("empty", "No content");
			return changes;
		}
		for (const el of this.content.querySelectorAll("[data-live-target]"))
			el.removeAttribute("data-live-target");
		const match = align(prev, next);
		const reused = new Set<number>();
		const updates: [HTMLElement, Drawn][] = [];
		const pending: { change: Change; node: Element; piece: Piece }[] = [];
		const matched = new Set<number>();
		let n = 0;
		for (let j = 0; j < next.length; j++) {
			const b = next[j] as Drawn;
			const i = match[j] ?? null;
			const old = i === null ? undefined : prev[i];
			if (i !== null) matched.add(i);
			if (old && same(old, b)) {
				b.node = old.node;
				reused.add(j);
				continue;
			}
			// The same element with a new body keeps its node: it draws again with its state.
			if (
				old &&
				old.piece.kind === "element" &&
				b.piece.kind === "element" &&
				old.piece.name === b.piece.name &&
				old.piece.text === b.piece.text
			) {
				updates.push([old.node as HTMLElement, b]);
				b.node = old.node;
				reused.add(j);
			}
			const target = this.#target(b, ++n);
			const change: Change = {
				kind: old ? (b.piece.kind === "html" ? "text" : "block") : "added",
				label: "",
				target,
			};
			changes.push(change);
			pending.push({ change, node: b.node, piece: b.piece });
		}
		for (let i = 0; i < prev.length; i++) {
			if (matched.has(i)) continue;
			const b = prev[i];
			if (!b) continue;
			changes.push({ kind: "removed", label: this.#label(b.node, b.piece), target: "" });
		}
		const place = this.#place();
		this.#reconcile(next, reused);
		for (const [el, b] of updates) this.#update(el, b);
		this.#pieces = next;
		this.show("ready");
		this.#highlights.apply(this.#comments);
		if (place) this.#keepPlace(place, prev, match);
		this.dispatchEvent(new Event("draw"));
		for (const p of pending) p.change.label = this.#label(p.node, p.piece);
		return changes;
	}

	/** Sets a new `?v=` on each image whose file changed. It gives the changes for the host. */
	async refreshImages(paths: string[], version: number): Promise<Change[]> {
		const { refreshImages } = await import("../live/patch");
		return refreshImages(this.shadow, paths, version);
	}

	/** Shows a change of the last patch: the block comes into view, with a ring for 1.2 s. */
	async showChange(target: string): Promise<void> {
		const id = CSS.escape(target);
		const el = this.content.querySelector(`[data-block="${id}"], [data-live-target="${id}"]`);
		if (!el) return;
		const { ring } = await import("../live/patch");
		ring(el);
	}

	async #text({ fresh = false }: { fresh?: boolean } = {}): Promise<string> {
		if (this.#markdown !== null) return this.#markdown;
		const src = this.getAttribute("src");
		if (src) {
			const res = await fetch(
				new URL(src, this.ownerDocument.baseURI),
				fresh ? { cache: "no-store" } : undefined,
			);
			if (!res.ok) throw new Error(`Could not read ${src} (${res.status})`);
			return res.text();
		}
		return this.querySelector('script[type="text/markdown"]')?.textContent ?? "";
	}

	/** The blocks of the pieces: each fenced block, and each top-level node of the Markdown HTML. */
	#split(pieces: Piece[]): Drawn[] {
		const out: Drawn[] = [];
		for (const piece of pieces) {
			const made = this.#node(piece);
			if (piece.kind !== "html") {
				const node = made as Element;
				const body =
					piece.kind === "element"
						? `${piece.name}|${JSON.stringify(piece.attrs)}|${piece.text ?? ""}`
						: `error|${piece.message}`;
				const key = piece.kind === "element" && piece.id ? `#${piece.id}` : `e${hash(body)}`;
				out.push({ key, piece, node, html: "" });
				continue;
			}
			for (const child of [...made.childNodes]) {
				if (child.nodeType !== 1) continue;
				const el = child as Element;
				const html = el.outerHTML;
				out.push({ key: `h${hash(html)}`, piece, node: el, html });
			}
		}
		return out;
	}

	/** The top-level nodes of the blocks: a row for each run of two or more t-kpi blocks. */
	#top(blocks: Drawn[]): Node[] {
		const out: Node[] = [];
		for (const u of this.#units(blocks))
			out.push(u.row ? this.#row(blocks, u) : (blocks[u.at]?.node as Node));
		return out;
	}

	/** The groups of blocks that share one top-level node. */
	#units(blocks: Drawn[]): Unit[] {
		const units: Unit[] = [];
		for (let i = 0; i < blocks.length; i++) {
			let j = i + 1;
			if (isKpi(blocks[i])) while (isKpi(blocks[j])) j++;
			units.push({ at: i, count: j - i, row: j - i >= 2 });
			i = j - 1;
		}
		return units;
	}

	#row(blocks: Drawn[], u: Unit): HTMLElement {
		const row = document.createElement("div");
		row.setAttribute("part", "kpi-row");
		for (let k = u.at; k < u.at + u.count; k++) row.append(blocks[k]?.node as Node);
		return row;
	}

	/** The id of a block for live.jump: the block id, or a new id on its node. */
	#target(b: Drawn, n: number): string {
		if (b.piece.kind === "element" && b.piece.id) return b.piece.id;
		const target = `d${n}`;
		b.node.setAttribute("data-live-target", target);
		return target;
	}

	/**
	 * Changes the top-level nodes to the new blocks. A block that stays keeps its node, and a
	 * node that stays at the top level does not move.
	 */
	#reconcile(next: Drawn[], reused: Set<number>): void {
		const old = [...this.content.childNodes] as ChildNode[];
		const tops: { node: ChildNode; stays: boolean }[] = [];
		for (const u of this.#units(next)) {
			if (!u.row) {
				const node = next[u.at]?.node as ChildNode;
				tops.push({ node, stays: reused.has(u.at) && node.parentNode === this.content });
				continue;
			}
			// The row stays when it holds exactly the blocks of the unit, in order.
			const parent = next[u.at]?.node.parentElement;
			const kids = parent?.childNodes;
			const stays =
				parent != null &&
				parent !== this.content &&
				kids != null &&
				kids.length === u.count &&
				[...kids].every((k, i) => k === next[u.at + i]?.node);
			tops.push({ node: stays ? parent : this.#row(next, u), stays });
		}
		let cursor = 0;
		for (const t of tops) {
			if (!t.stays) {
				this.content.insertBefore(t.node, old[cursor] ?? null);
				continue;
			}
			const at = old.indexOf(t.node, cursor);
			if (at < 0) {
				this.content.insertBefore(t.node, old[cursor] ?? null);
				continue;
			}
			for (let i = cursor; i < at; i++) old[i]?.remove();
			cursor = at + 1;
		}
		for (let i = cursor; i < old.length; i++) old[i]?.remove();
	}

	/** Gives the element the attributes of its new block. It draws again with its own state. */
	#update(el: HTMLElement, b: Drawn): void {
		const p = b.piece;
		if (p.kind !== "element") return;
		for (const a of [...el.attributes])
			if (a.name !== "data-block" && !(a.name in p.attrs)) el.removeAttribute(a.name);
		for (const [k, v] of Object.entries(p.attrs))
			if (el.getAttribute(k) !== v) el.setAttribute(k, v);
	}

	/** The first block in the viewport, with its offset. */
	#place(): Place | null {
		for (const el of this.content.children) {
			const r = el.getBoundingClientRect();
			if (r.bottom > 0) return { el, top: r.top };
		}
		return null;
	}

	/** Scrolls so that the block of the place, or the next block that was there, keeps its offset. */
	#keepPlace(place: Place, prev: Drawn[], match: (number | null)[]): void {
		const i = prev.findIndex((b) => b.node === place.el);
		const next = this.#pieces;
		let el: Element | undefined;
		for (let j = 0; j < next.length; j++) {
			const m = match[j] ?? null;
			if (m === null || m < i) continue;
			el = next[j]?.node;
			break;
		}
		if (!el?.isConnected) return;
		scrollBy(0, el.getBoundingClientRect().top - place.top);
	}

	/**
	 * The text of the nearest heading at or before the block, else the block id, else a word for
	 * its kind. At most 40 characters.
	 */
	#label(node: Element, piece: Piece): string {
		let heading = "";
		for (const h of this.content.querySelectorAll("h1,h2,h3,h4")) {
			if (
				h === node ||
				h.contains(node) ||
				(h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
			)
				heading = (h.textContent ?? "").replace(/\s+/g, " ").trim();
		}
		if (heading !== "") return heading.slice(0, 40);
		const id = piece.kind === "element" || piece.kind === "error" ? piece.id : null;
		if (id) return id.slice(0, 40);
		const word =
			node.getAttribute("part") === "table"
				? "Table"
				: (WORDS[node.tagName] ?? node.tagName.toLowerCase());
		return word.slice(0, 40);
	}

	#node(p: Piece): Node {
		if (p.kind === "html") {
			// A wide table scrolls in its own box.
			for (const table of p.fragment.querySelectorAll("table")) {
				const box = document.createElement("div");
				box.setAttribute("part", "table");
				table.replaceWith(box);
				box.append(table);
			}
			return p.fragment;
		}
		if (p.kind === "error") return this.#error(p.message);
		const el = document.createElement(p.name);
		for (const [k, v] of Object.entries(p.attrs)) el.setAttribute(k, v);
		if (p.id) el.setAttribute("data-block", p.id);
		if (p.text !== undefined) el.textContent = p.text;
		return el;
	}

	#error(message: string): HTMLElement {
		const box = document.createElement("div");
		box.setAttribute("part", "block-error");
		box.setAttribute("role", "alert");
		box.textContent = message;
		return box;
	}

	/** Reads the comments when the page declares the capability. Without it, nothing shows. */
	async #followComments(gen: number): Promise<void> {
		const trebi = window.trebi;
		if (!trebi) return;
		try {
			const cap = await trebi.use("comments");
			if (!cap || !this.current(gen)) return;
			this.#commentsOn = true;
			const read = async () => {
				try {
					this.comments = await cap.list({ all_versions: true });
				} catch (err) {
					console.warn(`t-markdown: ${messageOf(err)}`);
				}
			};
			this.#offChanged?.();
			this.#offChanged = trebi.on("comments.changed", () => void read());
			await read();
		} catch {
			// No comments here: the host did not declare them, or there is no host.
		}
	}

	#click(e: Event): void {
		if (!this.#commentsOn) return;
		const target = e.target as Element | null;
		const mark = target?.closest("mark[data-comment]");
		if (mark) {
			window.trebi?.emit("comment.focus", { comment: mark.getAttribute("data-comment") ?? "" });
			return;
		}
		const block = target?.closest("[data-block]")?.getAttribute("data-block");
		if (block) window.trebi?.emit("comment.focus", { block });
	}

	/** The text anchor of a selection of the rendered text, for a comment. The viewer of a doc calls it: `index.js` stays the only module that holds the anchor code. */
	quoteAnchor(range: Range, text: string): Anchor | null {
		return quoteAnchor(this.content, range, text);
	}

	/**
	 * An image for each block that can draw one, by block id. `ids` limits it. A block with no
	 * image (a table) is not in the result: the export uses its data.
	 */
	async snapshot(ids?: string[]): Promise<Record<string, BlockImage>> {
		await settled(this);
		const images: Record<string, BlockImage> = {};
		for (const el of this.content.querySelectorAll("[data-block]")) {
			const id = el.getAttribute("data-block") ?? "";
			if (ids && !ids.includes(id)) continue;
			if (!isSnapshottable(el)) continue;
			const image = await el.snapshot();
			if (image) images[id] = image;
		}
		return images;
	}
}
