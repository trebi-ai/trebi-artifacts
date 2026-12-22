import type {
	Anchor,
	Batch,
	CommentNewArgs,
	CommentRecord,
	CommentState,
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

/** A thread: its root comment, its replies in the order of the list, the words of the place of its root, and its tab. */
export interface Thread {
	root: CommentRecord;
	replies: CommentRecord[];
	label: string;
	tab: Tab;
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

/** Groups the comments into threads: each root with its replies, in the order of the list. A reply whose root is not in the list is out. */
export function threads(list: CommentRecord[]): Thread[] {
	return list
		.filter((c) => !c.parent_id)
		.map((root) => ({
			root,
			replies: list.filter((c) => c.parent_id === root.id),
			label: anchorLabel(root.anchor),
			tab: tabOf(root.state),
		}));
}

/** The count of the threads of each tab. */
export function tabCounts(t: Thread[]): Record<Tab, number> {
	const counts: Record<Tab, number> = { pending: 0, open: 0, resolved: 0 };
	for (const { tab } of t) counts[tab]++;
	return counts;
}

/** One pin for each thread: the id, the version and the state of its root, its anchor, and its number, which is the number of its card in the tray. */
export function pins(t: Thread[]): Pin[] {
	return t.map(({ root }, i) => ({
		id: root.id,
		n: root.version,
		num: i + 1,
		state: root.state,
		anchor: root.anchor,
	}));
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

/** Reads the comments of the open version, and the batches that have open comments. A version of 0 reads each one. */
export async function list(cfg: CommentsConfig): Promise<Required<CommentsListResult>> {
	const res = await fetch(route(cfg));
	if (!res.ok) throw await failure(res, "comments route");
	const body = (await res.json().catch(() => null)) as Partial<CommentsListResult> | null;
	// A list that is not an array is empty.
	const rows = (x: unknown) => (Array.isArray(x) ? x : []);
	const page = {
		comments: rows(body?.comments) as CommentRecord[],
		batches: rows(body?.batches) as Batch[],
	};
	const open = <T extends { version: number }>(all: T[]): T[] =>
		cfg.version > 0 ? all.filter((x) => x.version === cfg.version) : all;
	return { comments: open(page.comments), batches: open(page.batches) };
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

/** Sends the pending comments of the open version as one batch, with a note. */
export const submit = (cfg: CommentsConfig, note: string): Promise<Batch> =>
	post(cfg, "/submit", { version: cfg.version, note });
