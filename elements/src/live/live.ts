// live.js: the page tells the host page its scroll, and restores it after a reload.
// It uses literals, as board.js does, so the pack stays small.
const PROTOCOL = "trebi-artifact/1";
let last = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function send(): void {
	last = Date.now();
	timer = null;
	parent.postMessage(
		{ v: PROTOCOL, type: "event", name: "page.scroll", data: { x: scrollX, y: scrollY } },
		"*",
	);
}

addEventListener(
	"scroll",
	() => {
		if (timer) return;
		const wait = Math.max(0, 200 - (Date.now() - last));
		if (wait === 0) send();
		else timer = setTimeout(send, wait);
	},
	{ passive: true },
);

addEventListener("message", (ev: MessageEvent) => {
	const d = ev.data as {
		v?: unknown;
		type?: unknown;
		name?: unknown;
		data?: { x?: unknown; y?: unknown };
	} | null;
	if (!d || d.v !== PROTOCOL || d.type !== "event" || d.name !== "scroll.restore") return;
	const x = typeof d.data?.x === "number" ? d.data.x : 0;
	const y = typeof d.data?.y === "number" ? d.data.y : 0;
	scrollTo(x, y);
});
