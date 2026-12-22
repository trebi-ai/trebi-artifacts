// The tray of the review: the tabs, the threads, the composer and the submit. It is a lazy
// chunk: the host page loads it when comment mode starts. It has no DOM at load. It imports
// no value of the host page, nor of comments.ts, which is part of the host page.

import type { Anchor, CommentRecord, DOMSnapshot } from "../runtime/protocol";
import type { AnchorView, DeliveryLine, Tab, Thread } from "./comments";
import { el } from "./el";

/** A comment that the person writes: a new one on a place, a reply to a thread, or the change of a pending comment. */
export interface Composer {
	/** The words at the top of the composer: the place, "Reply to comment n", or "Edit comment". */
	label: string;
	anchor: Anchor;
	parent?: string;
	edit?: string;
	text?: string;
	/** A copy of the DOM of the page at the pick, for the crop of the comment. */
	snapshot?: DOMSnapshot;
}

/** What the tray shows. The host page keeps the state and renders the tray again after a change. */
export interface TrayState {
	tab: Tab;
	counts: Record<Tab, number>;
	threads: Thread[];
	/** The count of the comments that wait for a submit. */
	pending: number;
	composer: Composer | null;
	/** The thread that a pin named: its card comes into view with a ring. */
	focus: string | null;
	/** The URL of the crop of a comment, with `{comment}` in its place. Absent means no thumbnails. */
	crop?: string;
	/** The batches with open comments: the id, the count of the comments, and the delivery line. Null when the daemon gives no delivery. The Open tab shows one line for each. */
	batches: { id: string; count: number; delivery: DeliveryLine | null }[];
	/** The version of the page. 0 is a state in progress. */
	view: number;
	/** The thread whose popover of its origin shows, or null. */
	origin: string | null;
}

const TABS: [Tab, string][] = [
	["pending", "Pending"],
	["open", "Open"],
	["resolved", "Resolved"],
];
const EMPTY: Record<Tab, string> = {
	pending: "No pending comments",
	open: "No open comments",
	resolved: "No resolved comments",
};

/** The composer and the note field keep their nodes while the tray is open, so that a new render does not lose their text. */
let composerNode: { key: string; node: HTMLElement } | null = null;
let note: HTMLTextAreaElement | null = null;

function button(doc: Document, key: string, text: string, cls?: string): HTMLButtonElement {
	const b = el(doc, "button", cls ?? "button", text);
	b.type = "button";
	b.dataset.key = key;
	const [act, id] = key.split(":");
	b.dataset.act = act;
	if (id) b.dataset.id = id;
	return b;
}

/** The tag of the state of a thread. An addressed thread names the version of the change, and a click on it goes there when the page shows an older version. */
function stateTag(doc: Document, t: Thread, view: number): HTMLElement {
	// The tag is a button when the page shows a version older than the one that addressed the thread.
	return t.tag !== t.root.state && (t.root.addressed ?? 0) > view
		? button(doc, `goto:${t.root.id}`, t.tag, "state button goto")
		: el(doc, "span", "state", t.tag);
}

/** The crop of a comment under its text: a thumbnail of a crop that is ready, the text for a crop in the queue, or the reason of no crop. Null when the comment has no crop. `from` is the version of a thread of another version: the crop is of that version. */
function crop(
	doc: Document,
	root: CommentRecord,
	n: number,
	route?: string,
	from?: number,
): HTMLElement | null {
	const c = root.crop;
	if (!c) return null;
	const inVersion = from ? ` in v${from}` : "";
	if (c.state !== "ready" || !route)
		return el(
			doc,
			"p",
			"cropnote",
			c.state === "queued"
				? "Crop in the queue"
				: from
					? `No crop of v${from}`
					: `No crop: ${c.reason || "none"}`,
		);
	const b = button(doc, `crop:${root.id}`, "", "crop");
	b.setAttribute("aria-label", `Crop of comment ${n}${inVersion}, at full size`);
	const img = doc.createElement("img");
	img.src = new URL(route.replace("{comment}", encodeURIComponent(root.id)), location.href).href;
	img.alt = `Crop of comment ${n}${inVersion}`;
	img.loading = "lazy";
	if (c.w && c.h) img.style.aspectRatio = `${c.w} / ${c.h}`;
	b.append(img);
	return b;
}

/** The mark and the words of the anchor of a thread in this version. A changed thread has a button that shows its origin. */
function anchorLine(doc: Document, t: Thread): HTMLElement | null {
	const s = t.status;
	if (!s.text) return null;
	const MARKS: Record<AnchorView["mark"], string> = {
		none: "",
		changed: "▲",
		missing: "⊘",
		checking: "○",
		later: "↗",
	};
	const line = el(doc, "p", `anchor ${s.mark}`);
	const mark = el(doc, "span", "mark", MARKS[s.mark]);
	mark.setAttribute("aria-hidden", "true");
	line.append(mark, el(doc, "span", "words", s.text));
	if (s.mark === "changed")
		line.append(button(doc, `origin:${t.root.id}`, `Show v${t.root.version}`));
	return line;
}

/** A line of a batch on the Open tab: "Batch b7 · 3 comments", then the symbol and the words of its delivery. The symbol is for the eye only. */
function batch(doc: Document, b: TrayState["batches"][number]): HTMLElement {
	const line = el(doc, "div", "batch");
	line.dataset.key = `batch:${b.id}`;
	line.append(
		el(doc, "span", "where", `Batch ${b.id} · ${b.count} comment${b.count === 1 ? "" : "s"}`),
	);
	if (b.delivery) {
		const sym = el(doc, "span", "sym", b.delivery.symbol);
		sym.setAttribute("aria-hidden", "true");
		const row = el(doc, "span", "delivery");
		row.append(sym, ` ${b.delivery.text}`);
		line.append(row);
	}
	return line;
}

/** The popover of the origin of a thread: the crop of its version, or the words that say why there is none, and the button that opens that version at the thread. */
function origin(doc: Document, t: Thread, n: number, cropURL?: string): HTMLElement {
	const { root } = t;
	const pop = el(doc, "div", "popover");
	pop.setAttribute("role", "dialog");
	pop.setAttribute("aria-label", `Comment ${n} in v${root.version}`);
	const picture = crop(doc, root, n, cropURL, root.version);
	if (picture?.classList.contains("cropnote")) pop.append(el(doc, "p", "cropnote", t.label));
	pop.append(
		...(picture ? [picture] : []),
		button(doc, `open:${root.id}`, `Open v${root.version}`, "open"),
	);
	return pop;
}

/** A card of a thread: its number (the number of its pin), its place as a button that shows the pin or opens the version of the thread, the tag of its version, a tag with its state, its anchor in this version, its text, its crop, its replies, and its actions. */
function card(doc: Document, t: Thread, n: number, s: TrayState): HTMLElement {
	const { root, replies } = t;
	const done = root.state === "addressed" || root.state === "resolved";
	const { target } = t;
	const box = el(doc, "div", "thread");
	box.dataset.key = `thread:${root.id}`;
	box.dataset.state = root.state;
	const num = el(doc, "span", done ? "num done" : "num", done ? "✓" : String(n));
	num.setAttribute("aria-hidden", "true");
	const where = button(doc, `show:${root.id}`, t.label, "where");
	where.setAttribute(
		"aria-label",
		"open" in target ? `Open v${target.open} at comment ${n}` : `Show comment ${n} on the page`,
	);
	const head = el(doc, "div", "head");
	head.append(num, where);
	if (t.from) head.append(el(doc, "span", "origin", t.from));
	head.append(stateTag(doc, t, s.view));
	const anchor = anchorLine(doc, t);
	const picture = crop(doc, root, n, s.crop, root.version !== s.view ? root.version : undefined);
	box.append(
		head,
		...(anchor ? [anchor] : []),
		el(doc, "p", "text", root.text),
		...(picture ? [picture] : []),
	);
	for (const r of replies) {
		const who = [
			r.author_kind === "agent"
				? `agent${root.addressed ? ` · v${root.addressed}` : ""}`
				: r.author,
			r.state === "pending" ? "pending" : "",
		].filter((part) => part !== "");
		const reply = el(doc, "div", r.author_kind === "agent" ? "reply agent" : "reply");
		reply.append(el(doc, "div", "who", who.join(" · ")), el(doc, "p", "text", r.text));
		box.append(reply);
	}
	const acts = el(doc, "div", "acts");
	if (root.state === "pending")
		acts.append(button(doc, `edit:${root.id}`, "Edit"), button(doc, `delete:${root.id}`, "Delete"));
	else if (root.state !== "resolved")
		acts.append(
			button(doc, `reply:${root.id}`, "Reply"),
			button(doc, `resolve:${root.id}`, "Resolve"),
		);
	box.append(acts);
	if (s.origin === root.id) box.append(origin(doc, t, n, s.crop));
	return box;
}

/** The composer of the state. A composer of the same comment keeps its node; a new one starts with the text of an edit. Null when no composer is open. */
function composer(doc: Document, c: Composer | null): { node: HTMLElement | null; fresh: boolean } {
	if (!c) {
		composerNode = null;
		return { node: null, fresh: false };
	}
	const key = JSON.stringify([c.edit, c.parent, c.anchor]);
	if (composerNode?.key === key) return { node: composerNode.node, fresh: false };
	const box = el(doc, "div", "thread composer");
	const field = el(doc, "textarea", "field");
	field.dataset.key = "composer";
	field.setAttribute("aria-label", c.parent ? c.label : "Comment");
	field.value = c.text ?? "";
	const save = button(doc, "save", "Save");
	save.title = "Save (Ctrl+Enter)";
	// Save needs a text.
	const filled = () => {
		save.disabled = field.value.trim() === "";
	};
	field.addEventListener("input", filled);
	field.addEventListener("keydown", (ev) => {
		if (ev.key !== "Enter" || !(ev.ctrlKey || ev.metaKey) || ev.isComposing) return;
		ev.preventDefault();
		save.click();
	});
	filled();
	const acts = el(doc, "div", "acts");
	acts.append(button(doc, "cancel", "Cancel"), save);
	box.append(el(doc, "div", "head", c.label), field, acts);
	composerNode = { key, node: box };
	return { node: box, fresh: true };
}

/** The footer of the tray: the note for the batch and Submit. Null when no comment waits. */
function footer(doc: Document, s: TrayState): HTMLElement | null {
	if (s.pending === 0) {
		if (note) note.value = "";
		return null;
	}
	note ??= el(doc, "textarea", "field");
	note.dataset.key = "note";
	note.setAttribute("aria-label", "Note for the batch");
	note.placeholder = "Note for the batch (optional)";
	const foot = el(doc, "footer", "foot");
	foot.append(
		note,
		button(doc, "submit", s.pending === 1 ? "Submit 1 comment" : `Submit ${s.pending} comments`),
	);
	return foot;
}

/**
 * Renders the tray: the heading "Review", the tabs with their counts, the lines of the batches and
 * the threads of the tab, the composer when one is open, and the submit. The list of the same tab
 * keeps its scroll position. A new composer takes the
 * focus. The focus stays on the control that had it, else it goes to the tab that is on.
 */
export function render(root: HTMLElement, s: TrayState): void {
	const doc = root.ownerDocument;
	const active = doc.activeElement;
	const had = active && root.contains(active) ? (active as HTMLElement).dataset.key : undefined;
	const head = el(doc, "header", "top");
	const tabs = el(doc, "div", "tabs");
	tabs.setAttribute("role", "tablist");
	tabs.setAttribute("aria-label", "Review threads");
	for (const [name, text] of TABS) {
		const b = el(
			doc,
			"button",
			name === s.tab ? "button on" : "button",
			s.counts[name] ? `${text} ${s.counts[name]}` : text,
		);
		b.type = "button";
		b.dataset.tab = name;
		b.dataset.key = `tab:${name}`;
		b.setAttribute("role", "tab");
		b.setAttribute("aria-selected", String(name === s.tab));
		tabs.append(b);
	}
	// The arrow keys and Home and End move between the tabs and select one.
	tabs.addEventListener("keydown", (ev) => {
		const at = [...tabs.children].indexOf(ev.target as Element);
		const to =
			ev.key === "ArrowRight"
				? (at + 1) % TABS.length
				: ev.key === "ArrowLeft"
					? (at + TABS.length - 1) % TABS.length
					: ev.key === "Home"
						? 0
						: ev.key === "End"
							? TABS.length - 1
							: -1;
		if (to < 0 || at < 0) return;
		ev.preventDefault();
		(tabs.children[to] as HTMLElement).click();
	});
	head.append(el(doc, "h2", "title", "Review"), tabs);
	const list = el(doc, "div", "threads");
	list.setAttribute("role", "tabpanel");
	list.setAttribute("aria-label", `${TABS.find(([name]) => name === s.tab)?.[1]} comments`);
	const shown = s.threads.map((t, i) => ({ t, n: i + 1 })).filter(({ t }) => t.tab === s.tab);
	// The Open tab shows the batches with open comments above the threads.
	const lines = s.tab === "open" ? s.batches.map((b) => batch(doc, b)) : [];
	list.append(
		...lines,
		...(shown.length || lines.length
			? shown.map(({ t, n }) => card(doc, t, n, s))
			: [el(doc, "p", "empty", EMPTY[s.tab])]),
	);
	const c = composer(doc, s.composer);
	// The composer of a reply or of an edit takes the place of the actions of its thread, when the tab shows the thread.
	const id = s.composer?.parent ?? s.composer?.edit;
	const acts = id && list.querySelector(`[data-key="thread:${id}"] > .acts`);
	if (c.node && acts) acts.replaceWith(c.node);
	const foot = footer(doc, s);
	const old = root.querySelector(".threads");
	const same = old?.getAttribute("aria-label") === list.getAttribute("aria-label");
	const scroll = same ? (old?.scrollTop ?? 0) : 0;
	root.replaceChildren(head, list, ...(c.node && !acts ? [c.node] : []), ...(foot ? [foot] : []));
	list.scrollTop = scroll;
	const picked = s.focus ? root.querySelector<HTMLElement>(`[data-key="thread:${s.focus}"]`) : null;
	picked?.classList.add("focus");
	picked?.scrollIntoView({ block: "nearest" });
	// A control that a render replaced gets the focus again. A tab keeps the focus on the tab that is on, so the arrows move with it. A control that went away gives it to that tab.
	const back = c.fresh ? "composer" : had?.startsWith("tab:") ? `tab:${s.tab}` : had;
	if (back)
		(
			root.querySelector<HTMLElement>(`[data-key="${back}"]`) ??
			(tabs.children[TABS.findIndex(([name]) => name === s.tab)] as HTMLElement | undefined)
		)?.focus();
}
