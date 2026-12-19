// live.js: the page keeps its place across a change of its files. At load it reads its own
// source and keeps it as the baseline of the next diff. The host then sends it the names of the
// changed files, and the page patches itself in place. It uses literals, as board.js does, so
// the pack stays small.
import type { ScrollAnchor } from "../runtime/protocol";
import type { LiveState, PatchModule } from "./patch";

const PROTOCOL = "trebi-artifact/1";
const state: LiveState = { baseline: "", version: 0, targets: new Map() };
let last = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;
let queued: string[] | null = null;
let chunk: Promise<PatchModule> | null = null;
/** The patch code, loaded once, and only when the page needs it. */
const lazy = (): Promise<PatchModule> => (chunk ??= import("./patch"));

function send(name: string, data: unknown): void {
	parent.postMessage({ v: PROTOCOL, type: "event", name, data }, "*");
}

/**
 * The element at the top edge of the viewport, by path and offset. The host page sends this
 * anchor back after a new frame, and the lazy chunk, which holds the full anchor, scrolls the
 * element to its offset again. A bar that sticks to that edge at any scroll gives an anchor
 * that keeps no place: the chunk refuses it, and the host restores the pixels.
 */
function topAnchor(): { path: string; offset: number } | undefined {
	const el = document.elementsFromPoint(innerWidth / 2, 1)[0];
	if (!el || el === document.documentElement || el === document.body) return undefined;
	let path = "";
	for (let cur = el; cur.parentElement && cur !== document.body; cur = cur.parentElement)
		path = [...cur.parentElement.children].indexOf(cur) + (path && `/${path}`);
	return { path, offset: el.getBoundingClientRect().top };
}

function sendScroll(): void {
	last = Date.now();
	timer = null;
	const anchor = topAnchor();
	const data: { x: number; y: number; anchor?: { path: string; offset: number } } = {
		x: scrollX,
		y: scrollY,
	};
	if (anchor) data.anchor = anchor;
	send("page.scroll", data);
}

addEventListener(
	"scroll",
	() => {
		if (timer) return;
		const wait = 200 - (Date.now() - last);
		if (wait <= 0) sendScroll();
		else timer = setTimeout(sendScroll, wait);
	},
	{ passive: true },
);

async function patch(paths: string[]): Promise<void> {
	busy = true;
	try {
		const result = await (await lazy()).patchSelf(paths, state);
		if (result.remount) send("page.remount", { anchor: result.anchor });
		else send("page.patched", { changes: result.changes });
	} finally {
		busy = false;
		if (queued) {
			const next = queued;
			queued = null;
			void patch(next);
		}
	}
}

addEventListener("message", (ev: MessageEvent) => {
	const d = ev.data as {
		v?: unknown;
		type?: unknown;
		name?: unknown;
		data?: { x?: unknown; y?: unknown; paths?: string[]; target?: unknown; anchor?: ScrollAnchor };
	} | null;
	if (!d || d.v !== PROTOCOL || d.type !== "event") return;
	const data = d.data ?? {};
	if (d.name === "scroll.restore") {
		const back = () => scrollTo(Number(data.x) || 0, Number(data.y) || 0);
		if (data.anchor)
			void lazy().then((m) => m.restoreAnchor(document, data.anchor as ScrollAnchor) || back());
		else back();
		return;
	}
	if (d.name === "files.changed") {
		// The host page is the only sender, and it sends the names of the files as strings.
		const paths = data.paths;
		if (!paths?.length) return;
		if (busy) {
			queued = [...(queued ?? []), ...paths];
			return;
		}
		void patch(paths);
		return;
	}
	if (d.name === "live.jump" && typeof data.target === "string")
		void lazy().then((m) => m.jump(data.target as string, state));
});

// The baseline of the next diff: the source of this load. The page says that it can patch.
fetch(location.href, { cache: "no-store" })
	.then(
		(r) => (r.ok ? r.text() : ""),
		() => "",
	)
	.then((text) => {
		if (text) {
			state.baseline = text;
			send("page.live", { patch: true });
		}
	});
