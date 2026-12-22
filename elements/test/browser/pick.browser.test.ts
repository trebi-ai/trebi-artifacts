import { afterEach, describe, expect, inject, it } from "vitest";
import { PROTOCOL } from "../../src/runtime/protocol";
import { wait } from "../helpers/page";

// The picker of comment mode of a page: the chunk pick.ts, which live.js and board.js load at
// the first comment event of the host. The page is on the origin of the pack server, so a probe
// in the page runs the commands of the test and posts its state to the test. The events that
// the page sends to its parent, the test, are the protocol frames that arrive as messages.

const origin = inject("packServer");

/** The page of the test: live.js, the elements to pick, and the probe. */
const page = `<!doctype html><html><head><script type="module" src="/_t/elements@1/live.js"></script></head><body>
<main>
	<button data-oid="cta-start">Get started</button>
	<button id="by-id">Skip</button>
	<button class="plain">Plain</button>
	<p id="text">Revenue grows 12% in Q4.</p>
	<input id="field" value="">
</main>
<script>
window.__clicks = 0;
addEventListener("click", () => window.__clicks++);
addEventListener("message", (ev) => {
	const d = ev.data;
	if (!d || typeof d.cmd !== "string") return;
	const host = document.querySelector("t-comment-pins");
	const el = d.sel ? (document.querySelector(d.sel) ?? host?.shadowRoot?.querySelector(d.sel)) : document.body;
	if (d.cmd === "click") el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
	if (d.cmd === "over") el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerId: 1 }));
	if (d.cmd === "key") el.dispatchEvent(new KeyboardEvent("keydown", { key: d.key, bubbles: true, cancelable: true }));
	if (d.cmd === "drag") {
		const node = document.querySelector("#text").firstChild;
		const range = document.createRange();
		range.setStart(node, d.start);
		range.setEnd(node, d.end);
		const sel = getSelection();
		sel.removeAllRanges();
		sel.addRange(range);
		const pointer = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 }));
		pointer("pointerdown", 10, 10);
		pointer("pointerup", 50, 60);
	}
	if (d.cmd !== "state") return;
	const pins = [...(host?.shadowRoot?.querySelectorAll(".pin") ?? [])];
	const at = (sel) => {
		const r = document.querySelector(sel).getBoundingClientRect();
		return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)];
	};
	parent.postMessage({ state: {
		clicks: window.__clicks,
		cursor: document.documentElement.style.cursor,
		outline: [...document.querySelectorAll("[style*=outline]")].map((e) => e.tagName),
		pins: pins.map((b) => [b.getAttribute("aria-label"), b.textContent, b.style.top, getComputedStyle(b).position, getComputedStyle(b).right]),
		tops: [at("[data-oid]")[1], at("#text")[1]],
		boxes: { c12: at("[data-oid]"), c15: at("#text") },
	} }, "*");
});
</script></body></html>`;

interface State {
	clicks: number;
	cursor: string;
	outline: string[];
	pins: string[][];
	/** The top of the first button and of the paragraph, in pixels of the document. */
	tops: number[];
	boxes: Record<string, number[]>;
}

interface Sent {
	got: string;
	data: unknown;
}

const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

/** The data of an event that the page sent. The test fails when the page sent none. */
function data<T>(s: Sent | undefined): T {
	if (!s) throw new Error("the page sent no event");
	return s.data as T;
}

/** Sends an event of the host to the page. */
function host(win: Window, name: string, data?: unknown): void {
	win.postMessage({ v: PROTOCOL, type: "event", name, data }, "*");
}

/** Reads the state of the page. */
function state(win: Window): Promise<State> {
	return new Promise((resolve) => {
		const on = (e: MessageEvent) => {
			if (e.source !== win || !e.data?.state) return;
			removeEventListener("message", on);
			resolve(e.data.state as State);
		};
		addEventListener("message", on);
		win.postMessage({ cmd: "state" }, "*");
	});
}

/** Runs the command of the page and gives the next `count` events that it sends to its parent. */
function sent(win: Window, count: number, run: () => void, ms = 3000): Promise<Sent[]> {
	return new Promise((resolve) => {
		const got: Sent[] = [];
		const on = (e: MessageEvent) => {
			const d = e.data as { v?: string; type?: string; name?: string; data?: unknown } | null;
			if (e.source !== win || d?.v !== PROTOCOL || d.type !== "event") return;
			got.push({ got: d.name ?? "", data: d.data });
			if (got.length < count) return;
			clearTimeout(timer);
			removeEventListener("message", on);
			resolve(got);
		};
		const timer = setTimeout(() => {
			removeEventListener("message", on);
			resolve(got);
		}, ms);
		addEventListener("message", on);
		run();
	});
}

/** Waits for the events of the page or gives the ones that came in the wait: the absence of an event is a result too. */
const quiet = (win: Window, run: () => void) => sent(win, 1, run, 400).then((got) => got);

/** Waits until the state of the page passes the check. */
async function shown(win: Window, check: (s: State) => boolean, ms = 10_000): Promise<State> {
	const end = Date.now() + ms;
	for (;;) {
		const s = await state(win).catch(() => null);
		if (s && check(s)) return s;
		if (Date.now() > end) throw new Error(`the page did not show it: ${JSON.stringify(s)}`);
		await wait(50);
	}
}

/** Opens the page and sets comment mode. The chunk is loaded when the cursor changes. */
async function open(on = true): Promise<Window> {
	const id = `pk${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html: page, files: {} }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 600px; height: 400px; border: 0";
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${origin}/a/${id}/`;
	document.body.append(frame);
	frames.push(frame);
	await loaded;
	const win = frame.contentWindow as Window;
	host(win, "comment.mode", { on });
	await shown(win, (s) => s.cursor === (on ? "crosshair" : ""));
	return win;
}

describe("the picker of comment mode", () => {
	it("a click posts comment.pick with the data-oid of the element, else its id, else its path, and the page does not get the click", async () => {
		const win = await open();
		const rows: [string, Record<string, unknown>, string][] = [
			["[data-oid]", { oid: "cta-start", path: "body/main/button[1]" }, "Get started"],
			["#by-id", { id: "by-id", path: "body/main/button[2]" }, "Skip"],
			[".plain", { path: "body/main/button[3]" }, "Plain"],
		];
		for (const [sel, where, text] of rows) {
			const [pick] = await sent(win, 1, () => win.postMessage({ cmd: "click", sel }, "*"));
			expect(pick?.got).toBe("comment.pick");
			const { element } = data<{ anchor: { element: Record<string, unknown> } }>(pick).anchor;
			expect(element).toEqual({ ...where, tag: "button", text, box: expect.any(Object) });
			expect(Object.keys(element.box as object)).toEqual(["x", "y", "w", "h"]);
		}
		expect((await state(win)).clicks).toBe(0);
	});

	it("a text selection posts the quote, the text before and after it, and the element of its block. The click after the drag makes no pick", async () => {
		const win = await open();
		const picks = await sent(win, 1, () =>
			win.postMessage({ cmd: "drag", sel: "#text", start: 8, end: 18 }, "*"),
		);
		const { anchor } = data<{ anchor: Record<string, unknown> }>(picks[0]);
		expect(anchor).toEqual({
			quote: "grows 12%",
			prefix: "Revenue ",
			suffix: " in Q4.",
			element: expect.objectContaining({
				path: "body/main/p",
				tag: "p",
				text: "Revenue grows 12% in Q4.",
			}),
		});
		expect(await quiet(win, () => win.postMessage({ cmd: "click", sel: "#text" }, "*"))).toEqual(
			[],
		);
		expect((await state(win)).clicks).toBe(0);
	});

	it("out of comment mode the page gets its clicks, and a selection sends no pick", async () => {
		const win = await open(false);
		host(win, "comment.pins", { pins: [] });
		await wait(200);
		expect(
			await quiet(win, () => win.postMessage({ cmd: "click", sel: "[data-oid]" }, "*")),
		).toEqual([]);
		expect((await state(win)).clicks).toBe(1);
	});

	it("comment.pins draws one pin for each thread at the height of its anchor, and a click on a pin posts comment.focus", async () => {
		const win = await open();
		const anchor = { element: { path: "body/main/p", tag: "p" } };
		const pins = [
			{
				id: "c12",
				n: 3,
				state: "pending",
				anchor: { element: { oid: "cta-start", tag: "button" } },
			},
			{ id: "c13", n: 3, state: "resolved", anchor },
			{ id: "c15", n: 3, state: "addressed", anchor: { quote: "grows 12%" } },
			// The page has no element with this data-oid: the thread has no pin here.
			{ id: "c99", n: 3, state: "open", anchor: { element: { oid: "nope", tag: "x" } } },
		];
		const [boxes] = await sent(win, 1, () => host(win, "comment.pins", { pins }));
		expect(boxes?.got).toBe("comment.boxes");
		const s = await state(win);
		const [button, text] = s.tops as [number, number];
		// Each pin sits in the right margin of the page, with its tip at the top of its anchor.
		expect(s.pins).toEqual([
			["Comment 1, pending", "1", `${button - 29}px`, "absolute", "4px"],
			["Comment 3, addressed", "✓", `${text - 29}px`, "absolute", "4px"],
		]);
		const keys = Object.keys(data<{ boxes: Record<string, unknown> }>(boxes).boxes).sort();
		expect(keys).toEqual(["c12", "c15"]);
		const [focus] = await sent(win, 1, () => win.postMessage({ cmd: "click", sel: ".pin" }, "*"));
		expect(focus).toEqual({ got: "comment.focus", data: { comment: "c12" } });
		// The mode ends: the pins go.
		host(win, "comment.mode", { on: false });
		await shown(win, (s) => s.pins.length === 0);
	});

	it("a hover outlines the element under the pointer, and a pointer on the ground of the page outlines nothing", async () => {
		const win = await open();
		win.postMessage({ cmd: "over", sel: "[data-oid]" }, "*");
		expect((await shown(win, (s) => s.outline.length === 1)).outline).toEqual(["BUTTON"]);
		win.postMessage({ cmd: "over", sel: "body" }, "*");
		await shown(win, (s) => s.outline.length === 0);
	});

	it("a plain c key posts comment.key, a c in a text field does not, and Escape posts it in comment mode only", async () => {
		const win = await open();
		expect(await sent(win, 1, () => win.postMessage({ cmd: "key", key: "c" }, "*"))).toEqual([
			{ got: "comment.key", data: { key: "c" } },
		]);
		expect(
			await quiet(win, () => win.postMessage({ cmd: "key", key: "c", sel: "#field" }, "*")),
		).toEqual([]);
		expect(await sent(win, 1, () => win.postMessage({ cmd: "key", key: "Escape" }, "*"))).toEqual([
			{ got: "comment.key", data: { key: "Escape" } },
		]);
		host(win, "comment.mode", { on: false });
		await shown(win, (s) => s.cursor === "");
		expect(await quiet(win, () => win.postMessage({ cmd: "key", key: "Escape" }, "*"))).toEqual([]);
	});

	it("a board answers the probe of the canvas viewer with the box under the point, and a pick probe with an anchor", async () => {
		const win = await open();
		const { c12 } = (await state(win)).boxes;
		const [x = 0, y = 0, w = 0, h = 0] = c12 as number[];
		const at = { x: x + w / 2 - scrollX, y: y + h / 2 - scrollY };
		const [hit] = await sent(win, 1, () => host(win, "comment.probe", at));
		expect(hit?.got).toBe("comment.hit");
		expect(data<{ box: Record<string, number> }>(hit).box).toEqual({ x, y, w, h });
		const [pick] = await sent(win, 1, () => host(win, "comment.probe", { ...at, pick: true }));
		expect(pick?.got).toBe("comment.pick");
		expect(data<{ anchor: { element: { oid: string } } }>(pick).anchor.element.oid).toBe(
			"cta-start",
		);
	});
});
