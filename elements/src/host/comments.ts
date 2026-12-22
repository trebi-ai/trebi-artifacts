import type {
	Anchor,
	Batch,
	CommentNewArgs,
	CommentRecord,
	CommentState,
	CommentsAnchoredArgs,
	CommentsListResult,
	Pin,
} from "../runtime/protocol";
import { failure } from "./export";

/** The comments route in the config of the host page. */
export interface CommentsConfig {
	url: string;
	/** The number of the open page. 0 is a state in progress. */
	version: number;
	/** The URL of the crop of a comment, with `{comment}` in its place. Absent means no thumbnails. */
	crop?: string;
}

/** A tab of the tray. */
export type Tab = "pending" | "open" | "resolved";

/** What a click on a card of a thread does: it scrolls to the pin, or it opens the version of the thread. */
export type ClickTarget = { scroll: string } | { open: number; comment: string };

/** A thread: its root comment, its replies in the order of the list, the words of the place of its root, its tab, and what the tray shows for the page of version `view`: the tag of its state, the tag of its version ("from v3"), its anchor in that version, and what a click does. */
export interface Thread {
	root: CommentRecord;
	replies: CommentRecord[];
	label: string;
	tab: Tab;
	tag: string;
	from: string;
	status: AnchorView;
	target: ClickTarget;
}

/** The tab of a state: a pending comment is Pending, a resolved one is Resolved, and each other one (open, sent, addressed) is Open. */
export function tabOf(state: CommentState): Tab {
	return state === "pending" ? "pending" : state === "resolved" ? "resolved" : "open";
}

/** The words of the place of an anchor, with its kind first: "Element · button “Get started”", "Text · “Welcome to Acme”", "Block · revenue", "Image · hero.png · 412, 96 px", "Region · 524 × 54", "Canvas · near welcome.html", "Board · welcome.html". */
export function anchorLabel(a: Anchor): string {
	if (a.point) {
		const src = a.point.src ?? "";
		const file = (a.point.path ?? (src.startsWith("data:") ? "" : src)).split("/").pop();
		return `Image · ${file || "picture"} · ${a.point.x}, ${a.point.y} px`;
	}
	if (a.region) return `Region · ${Math.round(a.region.w)} × ${Math.round(a.region.h)}`;
	if (a.canvas) return `Canvas · near ${a.near ?? "no board"}`;
	if (a.quote) return `Text · “${a.quote}”`;
	if (a.element) return `Element · ${a.element.tag}${a.element.text ? ` “${a.element.text}”` : ""}`;
	if (a.board && !a.block) return `Board · ${a.board}`;
	if (a.block) return `Block · ${a.block}`;
	return "Comment";
}

/** The symbol and the words of the delivery of a batch. The symbol is for the eye only; the words say the state. */
export interface DeliveryLine {
	symbol: string;
	text: string;
}

/** The delivery line of a batch: a clock while it waits, an arrow while a path has it, and a check when the agent got it. The text is the label of the delivery. Null when the batch has no delivery. */
export function deliveryLine(b: Batch): DeliveryLine | null {
	const d = b.delivery;
	if (!d) return null;
	const symbol = d.state === "delivered" ? "✓" : d.state === "sending" ? "→" : "◷";
	return { symbol, text: d.label };
}

/** Groups the comments into threads of the page of version `view` (0 is a state in progress): each root with its replies, the newest thread first. A reply whose root is not in the list is out. */
export function threads(list: CommentRecord[], view: number): Thread[] {
	return list
		.filter((c) => !c.parent_id)
		.sort((a, b) => b.created_at.localeCompare(a.created_at))
		.map((root) => {
			const t: Thread = {
				root,
				replies: list.filter((c) => c.parent_id === root.id),
				label: anchorLabel(root.anchor),
				tab: tabOf(root.state),
				tag: "",
				from: "",
				status: { mark: "none", text: "" },
				target: { scroll: root.id },
			};
			t.tag = addressedText(t, view);
			t.from = root.version === view ? "" : originTag(t);
			t.status = statusText(t, view);
			t.target = clickTarget(t, view);
			return t;
		});
}

/** The count of the threads of each tab. */
export function tabCounts(t: Thread[]): Record<Tab, number> {
	const counts: Record<Tab, number> = { pending: 0, open: 0, resolved: 0 };
	for (const { tab } of t) counts[tab]++;
	return counts;
}

/** True for a comment of a version after the page that shows. A state in progress (version 0) is after each version. */
const later = (root: CommentRecord, view: number): boolean => view > 0 && root.version > view;

/** One pin for each thread that can show on the page: the id, the version and the state of its root, its anchor, its stored row in that version, and its number, which is the number of its card in the tray. A thread of a later version, and a thread whose anchor is missing, has no pin. */
export function pins(t: Thread[]): Pin[] {
	const out: Pin[] = [];
	t.forEach(({ root, target }, i) => {
		if (root.match?.status === "missing" || "open" in target) return;
		out.push({
			id: root.id,
			n: root.version,
			num: i + 1,
			state: root.state,
			anchor: root.anchor,
			...(root.match ? { match: root.match } : {}),
		});
	});
	return out;
}

/** The mark and the words of the anchor of a thread in the version that the page shows. A mark and words go together, so the color is not the only signal. */
export interface AnchorView {
	mark: "none" | "changed" | "missing" | "checking" | "later";
	text: string;
}

/** The anchor of a thread in the page of version `view`: "" when it is at the same place, "Changed since v3", "Not in v5", "Checking" while a page must still find it, and "From v6" for a thread of a later version. */
export function statusText(t: Thread, view: number): AnchorView {
	if (later(t.root, view)) return { mark: "later", text: `From v${t.root.version}` };
	switch (t.root.match?.status) {
		case "changed":
			return { mark: "changed", text: `Changed since v${t.root.version}` };
		case "missing":
			return { mark: "missing", text: `Not in v${view}` };
		case "pending":
			return { mark: "checking", text: "Checking" };
	}
	return { mark: "none", text: "" };
}

/** The tag of the version of a thread: "from v3". */
export const originTag = (t: Thread): string => `from v${t.root.version}`;

/** The tag of an addressed thread: "Addressed in v5", with " · Go to v5" when the page shows an older version. */
export function addressedText(t: Thread, view: number): string {
	const n = t.root.addressed;
	if (t.root.state !== "addressed" || !n) return t.root.state;
	return `Addressed in v${n}${view > 0 && view < n ? ` · Go to v${n}` : ""}`;
}

/** What a click on a thread does. A thread that the page can show scrolls to its pin. A thread whose anchor is missing, or of a later version, opens the version of its origin at the thread. */
export function clickTarget(t: Thread, view: number): ClickTarget {
	if (t.root.match?.status === "missing" || later(t.root, view))
		return { open: t.root.version, comment: t.root.id };
	return { scroll: t.root.id };
}

/** The absolute URL of the comments route of the config, with its child route when there is one. */
function route(cfg: CommentsConfig, child = ""): string {
	return new URL(cfg.url, location.href).href + child;
}

/** Posts to the route. With no body, the call has none. An error envelope of the host gives an Error with its message. */
async function post<T>(cfg: CommentsConfig, child: string, body?: unknown): Promise<T> {
	const res = await fetch(
		route(cfg, child),
		body === undefined
			? { method: "POST" }
			: {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body),
				},
	);
	if (!res.ok) throw await failure(res, "comments route");
	return (await res.json().catch(() => null)) as T;
}

const child = (id: string, name: string): string => `/${encodeURIComponent(id)}/${name}`;

/** Reads the threads of each version of the artifact, newest first, with the match of each anchor in the open version. The route decides what a state in progress (version 0) shows. */
export async function list(cfg: CommentsConfig): Promise<Required<CommentsListResult>> {
	const url = new URL(route(cfg));
	url.searchParams.set("all_versions", "1");
	if (cfg.version > 0) url.searchParams.set("in", String(cfg.version));
	const res = await fetch(url);
	if (!res.ok) throw await failure(res, "comments route");
	const body = (await res.json().catch(() => null)) as Partial<CommentsListResult> | null;
	// A list that is not an array is empty.
	const rows = (x: unknown) => (Array.isArray(x) ? x : []);
	return {
		comments: rows(body?.comments) as CommentRecord[],
		batches: rows(body?.batches) as Batch[],
	};
}

/** Adds a comment on the open version, or a reply with `parent_id`. */
export const add = (
	cfg: CommentsConfig,
	args: Omit<CommentNewArgs, "version">,
): Promise<CommentRecord> => post(cfg, "", { version: cfg.version, ...args });

/** Changes the text of a pending comment. */
export const edit = (cfg: CommentsConfig, id: string, text: string): Promise<CommentRecord> =>
	post(cfg, child(id, "edit"), { text });

/** Deletes a pending comment. */
export const remove = (cfg: CommentsConfig, id: string): Promise<unknown> =>
	post(cfg, child(id, "delete"));

/** Resolves a thread. */
export const resolve = (cfg: CommentsConfig, id: string): Promise<CommentRecord> =>
	post(cfg, child(id, "resolve"));

/** Sends the reports of the anchors of the pins to the route. The answer has the count of the rows that changed. */
export const anchored = (
	cfg: CommentsConfig,
	args: CommentsAnchoredArgs,
): Promise<{ changed: number }> => post(cfg, "/anchored", args);

/** Sends all pending comments of the artifact as one batch, with the open version and a note. */
export const submit = (cfg: CommentsConfig, note: string): Promise<Batch> =>
	post(cfg, "/submit", { version: cfg.version, note });
