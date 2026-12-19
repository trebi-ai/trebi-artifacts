// live.js: the page keeps its place across a change of its files. The sync with the host is in
// sync.ts, which board.js shares: the baseline at load, page.live, and the patch. This entry
// adds the scroll position of the page, which the host sends back after a new frame.
import type { ScrollAnchor } from "../runtime/protocol";
import { isEvent, lazy, post, sync } from "./sync";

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

let last = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function sendScroll(): void {
	last = Date.now();
	timer = null;
	const anchor = topAnchor();
	const data: { x: number; y: number; anchor?: { path: string; offset: number } } = {
		x: scrollX,
		y: scrollY,
	};
	if (anchor) data.anchor = anchor;
	post("page.scroll", data);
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

addEventListener("message", (ev: MessageEvent) => {
	const d = ev.data as {
		name?: unknown;
		data?: { x?: unknown; y?: unknown; anchor?: ScrollAnchor };
	} | null;
	if (!isEvent(d) || d.name !== "scroll.restore") return;
	const data = d.data ?? {};
	const back = () => scrollTo(Number(data.x) || 0, Number(data.y) || 0);
	if (data.anchor)
		void lazy().then((m) => m.restoreAnchor(document, data.anchor as ScrollAnchor) || back());
	else back();
});

sync();
