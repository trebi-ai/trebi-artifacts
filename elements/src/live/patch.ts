// The live patch of a page. live.js loads this chunk only when a file of the page changed, so
// its own budget stays small. The page fetches its own new HTML and changes only the parts that
// differ: a diff of two sources, with no dependency. See OVERSIRE-992 for the plan.
import type { Change, ScrollAnchor } from "../runtime/protocol";
import { post } from "./sync";

export interface PatchPlan {
	ops: PatchOp[];
	changes: Change[];
	remount: boolean;
	reason?: string;
}

/** A change of the body. `path` is a child-index path from `body`, in the coordinates of the baseline. */
export type PatchOp =
	| { op: "replace"; path: number[]; html: string }
	| { op: "insert"; path: number[]; html: string }
	| { op: "remove"; path: number[] };

export interface LiveState {
	/** The source of the last load or patch: the baseline of the next diff. */
	baseline: string;
	/** Counts the patches: the version in the URL of a stylesheet or an image. */
	version: number;
	/** The target of each change of the last patch, for live.jump. */
	targets: Map<string, Element>;
}

/** The exports of this chunk, for the type of the lazy import in live.ts. */
export type PatchModule = typeof import("./patch");

export type PatchResult =
	| { changes: Change[]; remount?: undefined }
	| { remount: true; anchor: ScrollAnchor | null; reason?: string };

const STYLE = /\.css$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i;
const HTML = /\.html?$/i;
const FIXED = /fixed|sticky/;
/** The scripts that the daemon or the page adds for the live view. A change of one is not a change of the page. */
const RUNTIME = /\/(live|board)\.js(\?|$)/i;

/** The word for a block that has no heading at or before it. */
const WORDS: Record<string, string> = {
	IMG: "Image",
	P: "Paragraph",
	UL: "List",
	OL: "List",
	TABLE: "Table",
	BLOCKQUOTE: "Quote",
	PRE: "Code",
	DL: "List",
};

/** The part of a page that holds the blocks of a patch: the document, or the shadow root of an element. */
type Scope = Document | ShadowRoot;

/** The text of the nearest heading at or before the block, else a word for its tag. At most 40 characters. */
function labelOf(doc: Scope, block: Element): string {
	let heading = "";
	for (const h of doc.querySelectorAll("h1,h2,h3,h4")) {
		if (
			h.contains(block) ||
			(h.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
		)
			heading = (h.textContent ?? "").replace(/\s+/g, " ").trim();
	}
	if (heading !== "") return heading.slice(0, 40);
	const word = WORDS[block.tagName] ?? block.tagName.toLowerCase();
	return word.slice(0, 40);
}

function keyOf(el: Element): string {
	return `${el.tagName}|${el.id}|${el.getAttribute("class") ?? ""}`;
}

/** The text nodes that are direct children of the element, with the spaces folded. */
function ownText(el: Element): string {
	let out = "";
	for (const n of el.childNodes) if (n.nodeType === 3) out += (n as Text).data;
	return out.replace(/\s+/g, " ").trim();
}

function attrsOf(el: Element): string {
	const parts: string[] = [];
	for (const a of el.attributes) parts.push(`${a.name}=${a.value}`);
	return `${el.tagName}[${parts.sort().join(",")}]`;
}

function stylesOf(doc: Document): string {
	return [...doc.head.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");
}

function sameAll(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((v, i) => v === b[i]);
}

function resolve(doc: Document, path: number[]): Element | null {
	let el: Element = doc.body;
	for (const at of path) {
		const next = el.children[at];
		if (!next) return null;
		el = next;
	}
	return el;
}

/** A copy of the block of the new source, in the document of the page. */
function make(doc: Document, html: string): Element | null {
	const t = doc.createElement("template");
	t.innerHTML = html;
	return t.content.firstElementChild;
}

/** The text of an element, as the anchor keeps it. */
function textOf(el: Element): string {
	return (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 64);
}

/**
 * Compares two parsed sources and gives the smallest changed blocks of the body. A change of a
 * script gives `remount`. Pure: it reads no live DOM.
 */
export function planPatch(
	before: Document,
	after: Document,
	ignore: (el: Element) => boolean,
): PatchPlan {
	const plan: PatchPlan = { ops: [], changes: [], remount: false };
	const scripts = (d: Document) =>
		[...d.querySelectorAll("script")].filter((s) => !ignore(s)).map((s) => s.outerHTML);
	if (!sameAll(scripts(before), scripts(after))) {
		plan.remount = true;
		plan.reason = "a script changed";
		return plan;
	}
	diffChildren(before.body, after.body, [], plan, after);
	// A changed block that holds a script asks for a new frame too: a copy of a script can run again.
	for (const op of plan.ops) {
		const holds =
			op.op === "remove"
				? !!resolve(before, op.path)?.querySelector("script")
				: /<script[\s/>]/i.test(op.html);
		if (holds) {
			plan.remount = true;
			plan.reason = "a changed block holds a script";
			plan.ops = [];
			plan.changes = [];
			return plan;
		}
	}
	const links = (d: Document) =>
		[...d.head.querySelectorAll("link[rel~='stylesheet']")].map(
			(l) => l.getAttribute("href") ?? "",
		);
	if (!sameAll(links(before), links(after)))
		plan.changes.push({ kind: "style", label: "Stylesheet", target: "" });
	if (stylesOf(before) !== stylesOf(after))
		plan.changes.push({ kind: "style", label: "Styles", target: "" });
	return plan;
}

/** The table of the longest common subsequence of two lists of elements, on their keys. */
function lcsTable(bs: Element[], as: Element[]): number[][] {
	const n = bs.length;
	const m = as.length;
	const dp: number[][] = [];
	for (let i = 0; i <= n; i++) dp.push(new Array<number>(m + 1).fill(0));
	for (let i = n - 1; i >= 0; i--) {
		const row = dp[i] as number[];
		const next = dp[i + 1] as number[];
		for (let j = m - 1; j >= 0; j--)
			row[j] =
				keyOf(bs[i] as Element) === keyOf(as[j] as Element)
					? (next[j + 1] as number) + 1
					: Math.max(next[j] as number, row[j + 1] as number);
	}
	return dp;
}

/**
 * For each child of the baseline parent, the live node that is the same block, or null. A script
 * of the page can add a node that the source does not hold, anywhere: the index alone would then
 * name the wrong node. The match is the keyed longest common subsequence of the two lists.
 */
function alignChildren(live: Element, base: Element): (Element | null)[] {
	const bs = [...base.children];
	const ls = [...live.children];
	const dp = lcsTable(bs, ls);
	const out: (Element | null)[] = new Array(bs.length).fill(null);
	let i = 0;
	let j = 0;
	while (i < bs.length && j < ls.length) {
		if (keyOf(bs[i] as Element) === keyOf(ls[j] as Element)) {
			out[i] = ls[j] as Element;
			i++;
			j++;
		} else if (((dp[i + 1] as number[])[j] as number) >= ((dp[i] as number[])[j + 1] as number))
			i++;
		else j++;
	}
	return out;
}

/** The live node of a path in the coordinates of the baseline: each level aligns its children. */
function resolveLive(doc: Document, base: Document, path: number[]): Element | null {
	let live: Element = doc.body;
	let b: Element = base.body;
	for (const at of path) {
		const next = b.children[at];
		if (!next) return null;
		const found = alignChildren(live, b)[at];
		if (!found) return null;
		live = found;
		b = next;
	}
	return live;
}

/**
 * A recursive diff of the children, with a keyed match on tag, id and class. `doc` is the new
 * document: a removed block gets its label from the document that still holds it.
 */
function diffChildren(
	b: Element,
	a: Element,
	path: number[],
	plan: PatchPlan,
	doc: Document,
): void {
	const bs = [...b.children];
	const as = [...a.children];
	const n = bs.length;
	const m = as.length;
	const dp = lcsTable(bs, as);
	type Edit = { op: "insert" | "remove"; at: number; el: Element };
	const edits: Edit[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (keyOf(bs[i] as Element) === keyOf(as[j] as Element)) {
			diffBlock(bs[i] as Element, as[j] as Element, [...path, i], plan, doc);
			i++;
			j++;
		} else if (((dp[i + 1] as number[])[j] as number) >= ((dp[i] as number[])[j + 1] as number)) {
			edits.push({ op: "remove", at: i, el: bs[i] as Element });
			i++;
		} else {
			edits.push({ op: "insert", at: i, el: as[j] as Element });
			j++;
		}
	}
	while (i < n) {
		edits.push({ op: "remove", at: i, el: bs[i] as Element });
		i++;
	}
	while (j < m) {
		edits.push({ op: "insert", at: i, el: as[j] as Element });
		j++;
	}
	for (const e of edits) {
		const p = [...path, e.at];
		if (e.op === "remove") {
			plan.ops.push({ op: "remove", path: p });
			plan.changes.push({ kind: "removed", label: labelOf(b.ownerDocument, e.el), target: "" });
		} else {
			plan.ops.push({ op: "insert", path: p, html: e.el.outerHTML });
			plan.changes.push({ kind: "added", label: labelOf(doc, e.el), target: "" });
		}
	}
}

/** One matched pair. A changed attribute or a changed text replaces the block; else its children are compared. */
function diffBlock(b: Element, a: Element, path: number[], plan: PatchPlan, doc: Document): void {
	if (attrsOf(b) !== attrsOf(a) || ownText(b) !== ownText(a)) {
		plan.ops.push({ op: "replace", path, html: a.outerHTML });
		plan.changes.push({ kind: "text", label: labelOf(doc, a), target: "" });
		return;
	}
	diffChildren(b, a, path, plan, doc);
}

/**
 * Applies a plan to the live page. Each op finds, at its path, the live node that is the same
 * block as the node of the baseline, and must have its tag. `ok` is false when it does not: the
 * caller then asks for a new frame. `applied` holds the new blocks, in the order of the ops,
 * without the removed ones.
 */
export function applyPatch(
	doc: Document,
	plan: PatchPlan,
	before: Document,
): { applied: Element[]; ok: boolean } {
	const made = new Map<PatchOp, Element>();
	const groups = new Map<string, PatchOp[]>();
	for (const op of plan.ops) {
		const k = op.path.slice(0, -1).join("/");
		const g = groups.get(k);
		if (g) g.push(op);
		else groups.set(k, [op]);
	}
	for (const [k, ops] of groups) {
		const parentPath = k === "" ? [] : k.split("/").map(Number);
		const live = resolveLive(doc, before, parentPath);
		const base = resolve(before, parentPath);
		if (!live || !base || live.tagName !== base.tagName) return { applied: [], ok: false };
		// The live node of each child of the baseline parent, at the index of the baseline.
		const kids = alignChildren(live, base);
		const baseKids = [...base.children];
		for (const op of ops) {
			const at = op.path[op.path.length - 1] as number;
			if (op.op === "insert" && at >= kids.length) continue;
			const l = kids[at];
			const b = baseKids[at];
			if (!l || !b || l.tagName !== b.tagName) return { applied: [], ok: false };
		}
		// From the end, so the indices of the other ops stay valid. At one index, the inserts go first.
		const sorted = [...ops].sort((x, y) => {
			const dx = x.path[x.path.length - 1] as number;
			const dy = y.path[y.path.length - 1] as number;
			if (dx !== dy) return dy - dx;
			return x.op === "insert" ? -1 : y.op === "insert" ? 1 : 0;
		});
		for (const op of sorted) {
			const at = op.path[op.path.length - 1] as number;
			if (op.op === "remove") {
				kids[at]?.remove();
				continue;
			}
			const node = make(doc, op.html);
			if (!node) return { applied: [], ok: false };
			if (op.op === "replace") (kids[at] as Element).replaceWith(node);
			else live.insertBefore(node, kids[at] ?? null);
			made.set(op, node);
		}
	}
	const applied: Element[] = [];
	for (const op of plan.ops) {
		const node = made.get(op);
		if (node) applied.push(node);
	}
	return { applied, ok: true };
}

/** The head styles of the new source: the links that come and go, and the text of the inline styles. */
function syncStyles(doc: Document, after: Document): void {
	const live = [...doc.head.querySelectorAll("link[rel~='stylesheet']")];
	const next = [...after.head.querySelectorAll("link[rel~='stylesheet']")];
	const hrefOf = (l: Element) => l.getAttribute("href") ?? "";
	for (const l of live) if (!next.some((n) => hrefOf(n) === hrefOf(l))) l.remove();
	for (const n of next) {
		if (live.some((l) => hrefOf(l) === hrefOf(n) && l.isConnected)) continue;
		doc.head.append(n.cloneNode(false));
	}
	const ls = [...doc.head.querySelectorAll("style")];
	const ns = [...after.head.querySelectorAll("style")];
	for (let i = 0; i < Math.max(ls.length, ns.length); i++) {
		if (i >= ns.length) {
			ls[i]?.remove();
			continue;
		}
		const text = ns[i]?.textContent ?? "";
		if (i >= ls.length) {
			const s = doc.createElement("style");
			s.textContent = text;
			doc.head.append(s);
		} else if (ls[i]?.textContent !== text) (ls[i] as HTMLElement).textContent = text;
	}
}

/**
 * Swaps each stylesheet for a copy with `?v=<version>`, and removes the old link when the copy
 * loaded: no flash of unstyled text.
 */
export function swapStyles(doc: Document, version: number): Promise<void> {
	const links = [...doc.querySelectorAll("link[rel~='stylesheet']")] as HTMLLinkElement[];
	return Promise.all(
		links.map(
			(old) =>
				new Promise<void>((done) => {
					const fresh = old.cloneNode(false) as HTMLLinkElement;
					const u = new URL(fresh.href);
					u.searchParams.set("v", String(version));
					fresh.href = u.href;
					let timer: ReturnType<typeof setTimeout> | null = null;
					const finish = () => {
						if (timer !== null) clearTimeout(timer);
						old.remove();
						done();
					};
					timer = setTimeout(finish, 2000);
					fresh.addEventListener("load", finish, { once: true });
					fresh.addEventListener("error", finish, { once: true });
					old.after(fresh);
				}),
		),
	).then(() => undefined);
}

/** Gives `url` a new `?v=` when its path ends with a changed path. Null when it does not. */
function bump(url: string, paths: string[], version: number, base: string): string | null {
	let u: URL;
	try {
		u = new URL(url, base);
	} catch {
		return null;
	}
	const p = decodeURIComponent(u.pathname);
	if (!paths.some((c) => p === `/${c}` || p.endsWith(`/${c}`))) return null;
	u.searchParams.set("v", String(version));
	return u.href;
}

function bumpSrcset(value: string, paths: string[], version: number, base: string): string | null {
	let out: string | null = null;
	const parts = value.split(",");
	const next = parts.map((part) => {
		const bits = part.trim().split(/\s+/);
		const url = bump(bits[0] ?? "", paths, version, base);
		if (url === null) return part;
		out = "";
		bits[0] = url;
		return bits.join(" ");
	});
	return out === null ? null : next.join(", ");
}

/**
 * Sets a new `?v=` on each image whose file changed. The target of each change is the id that
 * the element carries in `data-live`, so a jump finds it without a list in the page.
 */
export function refreshImages(doc: Scope, paths: string[], version: number): Change[] {
	const changes: Change[] = [];
	const base = doc.baseURI;
	let n = 0;
	for (const el of doc.querySelectorAll("img,source,image")) {
		let changed = false;
		for (const attr of ["src", "srcset", "href"]) {
			const raw = el.getAttribute(attr);
			if (raw === null) continue;
			const next =
				attr === "srcset" ? bumpSrcset(raw, paths, version, base) : bump(raw, paths, version, base);
			if (next !== null) {
				el.setAttribute(attr, next);
				changed = true;
			}
		}
		if (!changed) continue;
		const target = `i${++n}`;
		el.setAttribute("data-live", target);
		changes.push({ kind: "image", label: labelOf(doc, el), target });
	}
	return changes;
}

/** Shows a change of the last patch: the element of the target comes into view, with a ring. */
export function jump(target: string, state: LiveState): void {
	const el = state.targets.get(target);
	if (el) ring(el);
}

/** The element comes into view, with a ring for 1.2 s. No animation with a reduced motion. */
export function ring(el: Element): void {
	const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
	el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
	el.classList.add("live-ring");
	const style = (el as HTMLElement).style;
	style.outline = "2px solid currentColor";
	style.outlineOffset = "2px";
	setTimeout(() => {
		el.classList.remove("live-ring");
		style.outline = "";
		style.outlineOffset = "";
	}, 1200);
}

/** The child-index path of an element, from `body`. */
export function pathOf(el: Element): string {
	const parts: number[] = [];
	let cur: Element | null = el;
	while (cur?.parentElement && cur !== document.body) {
		parts.unshift([...cur.parentElement.children].indexOf(cur));
		cur = cur.parentElement;
	}
	return parts.join("/");
}

/** The first element in the viewport, with its path, id, text and offset. */
export function anchorOf(doc: Document): ScrollAnchor | null {
	let fallback: ScrollAnchor | null = null;
	for (const el of doc.body.querySelectorAll("*")) {
		const r = el.getBoundingClientRect();
		if (r.bottom <= 0 || r.top >= innerHeight) continue;
		// A fixed or a sticky bar sits at the top of the viewport at any scroll: it keeps no place.
		if (FIXED.test(getComputedStyle(el).position)) continue;
		const a: ScrollAnchor = {
			path: pathOf(el),
			offset: r.top,
			...(el.id ? { id: el.id } : {}),
			...(el.textContent?.trim() ? { text: textOf(el) } : {}),
		};
		if (r.top >= 0) return a;
		fallback ??= a;
	}
	return fallback;
}

/**
 * Finds the element of an anchor by id, else by path (with a text check when the anchor has
 * its text), and scrolls it back to its offset. A short anchor has a path and an offset only.
 */
export function restoreAnchor(doc: Document, a: ScrollAnchor): boolean {
	let el: Element | null = null;
	if (a.id) el = doc.getElementById(a.id);
	if (!el && a.path !== "") {
		const found = resolve(doc, a.path.split("/").map(Number));
		if (found && (!a.text || textOf(found) === a.text)) el = found;
	}
	// The blocks above the reader moved: find the same block again by its text.
	if (!el && a.text) {
		for (const candidate of doc.body.querySelectorAll("*")) {
			if (textOf(candidate) === a.text) {
				el = candidate;
				break;
			}
		}
	}
	// A fixed or a sticky bar keeps no place in the document: the caller restores the pixels.
	if (!el || FIXED.test(getComputedStyle(el).position)) return false;
	scrollTo(scrollX, el.getBoundingClientRect().top + scrollY - a.offset);
	return true;
}

/** The path of the entry, relative to the folder of the artifact. Empty when the address names the folder. */
function entryPath(): string {
	const m = /^\/a\/[^/]+\/(.*)$/.exec(location.pathname);
	if (!m) return "";
	try {
		return decodeURIComponent(m[1] ?? "");
	} catch {
		return m[1] ?? "";
	}
}

const fileLabel = (p: string): string => p.split("/").pop()?.replace(STYLE, "") || "Stylesheet";

/** The runtime scripts of the live view: the daemon adds live.js to a page and board.js to a board. Their change is not a change of the page. */
const ignoreRuntime = (el: Element): boolean =>
	el.tagName === "SCRIPT" && RUNTIME.test(el.getAttribute("src") ?? "");

let busy = false;
let queued: string[] = [];

/**
 * The events of the host that need this chunk, for live.js and board.js: files.changed patches
 * the page and posts page.patched or page.remount to the parent; live.jump shows a change of
 * the last patch. A change that comes during a patch waits for it.
 */
export async function onHost(
	name: "files.changed" | "live.jump",
	data: unknown,
	state: LiveState,
): Promise<void> {
	const d = data as { target?: unknown; paths?: unknown } | null;
	if (name === "live.jump") {
		if (typeof d?.target === "string") jump(d.target, state);
		return;
	}
	const paths = Array.isArray(d?.paths)
		? d.paths.filter((p): p is string => typeof p === "string")
		: [];
	if (paths.length === 0) return;
	if (busy) {
		queued.push(...paths);
		return;
	}
	busy = true;
	try {
		const result = await patchSelf(paths, state);
		if (result.remount) post("page.remount", { anchor: result.anchor });
		else post("page.patched", { changes: result.changes });
	} finally {
		busy = false;
		if (queued.length > 0) {
			const next = queued;
			queued = [];
			void onHost("files.changed", { paths: next }, state);
		}
	}
}

/**
 * Reads the changed paths, fetches the new entry, and patches the page. A change that the page
 * cannot patch gives `{remount, anchor}`. At the root of a folder, any `.html` change reads as
 * a change of the entry: the same source means that another page of the folder changed, and
 * the view stays.
 */
export async function patchSelf(paths: string[], state: LiveState): Promise<PatchResult> {
	const sorted = [...new Set(paths)].sort();
	const entry = entryPath();
	const isEntry = (p: string) => (entry === "" ? HTML.test(p) : p === entry);
	const here = (): ScrollAnchor | null => anchorOf(document);
	const rest = sorted.filter((p) => !STYLE.test(p) && !IMAGE.test(p) && !isEntry(p));
	if (rest.length > 0) return { remount: true, anchor: here(), reason: `${rest[0]} changed` };
	state.targets.clear();
	const changes: Change[] = [];
	if (sorted.some(isEntry)) {
		let text: string;
		try {
			const res = await fetch(location.href, { cache: "no-store" });
			if (!res.ok)
				return { remount: true, anchor: here(), reason: `the entry answered ${res.status}` };
			text = await res.text();
		} catch {
			return { remount: true, anchor: here(), reason: "the entry did not load" };
		}
		if (text !== state.baseline) {
			const before = new DOMParser().parseFromString(state.baseline, "text/html");
			const after = new DOMParser().parseFromString(text, "text/html");
			const plan = planPatch(before, after, ignoreRuntime);
			if (plan.remount) return { remount: true, anchor: here(), reason: plan.reason };
			const keep = here();
			state.version++;
			const { applied, ok } = applyPatch(document, plan, before);
			if (!ok) return { remount: true, anchor: keep, reason: "the live page left its baseline" };
			syncStyles(document, after);
			let k = 0;
			for (let i = 0; i < plan.ops.length; i++) {
				const op = plan.ops[i] as PatchOp;
				const change = plan.changes[i];
				if (!change || op.op === "remove") continue;
				const el = applied[k++];
				if (!el) continue;
				const target = `c${i + 1}`;
				change.target = target;
				state.targets.set(target, el);
			}
			changes.push(...plan.changes);
			state.baseline = text;
			if (keep) restoreAnchor(document, keep);
		}
	}
	const styles = sorted.filter((p) => STYLE.test(p));
	if (styles.length > 0) {
		state.version++;
		await swapStyles(document, state.version);
		for (const p of styles) changes.push({ kind: "style", label: fileLabel(p), target: "" });
	}
	const images = sorted.filter((p) => IMAGE.test(p));
	if (images.length > 0) {
		state.version++;
		for (const change of refreshImages(document, images, state.version)) {
			const el = document.querySelector(`[data-live="${change.target}"]`);
			if (el) state.targets.set(change.target, el);
			changes.push(change);
		}
	}
	return { changes };
}
