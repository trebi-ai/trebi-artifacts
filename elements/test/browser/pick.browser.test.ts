import { afterEach, describe, expect, inject, it } from "vitest";
import { domSnapshot } from "../../src/live/snapshot";
import type { Anchor } from "../../src/runtime/protocol";
import { PROTOCOL } from "../../src/runtime/protocol";
import { wait } from "../helpers/page";

// The picker of comment mode of a page: the chunk pick.ts, which live.js and board.js load at
// the first comment event of the host. The page is on the origin of the pack server, so a probe
// in the page runs the commands of the test and posts its state to the test. The events that
// the page sends to its parent, the test, are the protocol frames that arrive as messages.
// The picture of the page is 600 by 400 on the screen and 1200 by 800 in its file: a pixel of
// the page is two natural pixels.

const origin = inject("packServer");

/** A picture of 1200 by 800 natural pixels: the page shows it at 600 by 400, so each pixel of the page is 2 natural pixels. */
const hero = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#d7e4fa"/></svg>`;

/** The page of the test: live.js, the elements to pick, a picture, two rows for a region, and the probe. */
const page = `<!doctype html><html><head><script type="module" src="/_t/elements@1/live.js"></script></head><body>
<!-- A fixed height for main puts the picture at a whole number of pixels in each browser. -->
<main style="height: 160px">
	<button data-oid="cta-start">Get started</button>
	<button id="by-id">Skip</button>
	<button class="plain">Plain</button>
	<p id="text">Revenue grows 12% in Q4.</p>
	<input id="field" value="">
</main>
<img id="hero" src="hero.svg" style="display: block; width: 600px; height: 400px" alt="">
<form style="width: 300px; padding: 10px">
	<div class="fields" style="height: 40px"><input value="a"></div>
	<div class="actions" style="height: 40px"><button type="button">Send</button></div>
</form>
<dialog id="menu"><p>Menu</p></dialog>
<script>
window.__clicks = 0;
addEventListener("click", () => window.__clicks++);
addEventListener("message", (ev) => {
	const d = ev.data;
	if (!d || typeof d.cmd !== "string") return;
	const host = document.querySelector("t-comment-pins");
	const sel = (s) => document.querySelector(s) ?? host?.shadowRoot?.querySelector(s);
	const el = d.at ? document.elementFromPoint(d.at[0], d.at[1]) : d.sel ? sel(d.sel) : document.body;
	const pointer = (type, at, target = el) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at[0], clientY: at[1], pointerId: 1 }));
	if (d.cmd === "click") el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: d.at?.[0] ?? 0, clientY: d.at?.[1] ?? 0 }));
	if (d.cmd === "over") el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerId: 1 }));
	if (d.cmd === "move") pointer("pointermove", d.at);
	if (d.cmd === "out") el.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerId: 1 }));
	// WebKit fires no focus event while the window is not active: the probe sends the events itself.
	if (d.cmd === "focus") el.dispatchEvent(new FocusEvent(d.blur ? "blur" : "focus"));
	if (d.cmd === "fill") {
		document.querySelector("#field").value = "typed";
		document.querySelector("#menu").showModal();
	}
	if (d.cmd === "key") el.dispatchEvent(new KeyboardEvent("keydown", { key: d.key, bubbles: true, cancelable: true }));
	// The gesture of a pointer: down at d.down, a move to d.move, up at d.up, then the click of the browser.
	if (d.cmd === "gesture") {
		pointer("pointerdown", d.down, document.elementFromPoint(d.down[0], d.down[1]));
		if (d.move) pointer("pointermove", d.move);
		pointer("pointerup", d.up);
		const up = document.elementFromPoint(d.up[0], d.up[1]);
		up.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: d.up[0], clientY: d.up[1] }));
	}
	if (d.cmd === "drag") {
		const node = document.querySelector("#text").firstChild;
		const range = document.createRange();
		range.setStart(node, d.start);
		range.setEnd(node, d.end);
		const sel = getSelection();
		sel.removeAllRanges();
		sel.addRange(range);
		pointer("pointerdown", [10, 10]);
		pointer("pointerup", [50, 60]);
	}
	if (d.cmd === "state") {
		const loupe = document.querySelector("t-comment-loupe");
		parent.postMessage({ state: {
			clicks: window.__clicks,
			cursor: document.documentElement.style.cursor,
			outline: [...document.querySelectorAll("[style*=outline]")].map((e) => e.tagName),
			pins: [...(host?.shadowRoot?.querySelectorAll(".pin") ?? [])].map((b) => [b.getAttribute("aria-label"), b.textContent, b.style.top, b.style.left, getComputedStyle(b).position, b.style.right || getComputedStyle(b).right]),
			tops: [at("[data-oid]")[1], at("#text")[1]],
			boxes: { c12: at("[data-oid]"), c15: at("#text"), hero: at("#hero"), byId: at("#by-id"), fields: at(".fields"), actions: at(".actions") },
			loupe: loupe ? [getComputedStyle(loupe).display, loupe.shadowRoot.querySelector("output").textContent, loupe.style.width] : null,
			marks: [...(host?.shadowRoot?.querySelectorAll(".rb") ?? [])].map((m) => m.style.cssText),
		} }, "*");
	}
});
const at = (sel) => {
	const r = document.querySelector(sel).getBoundingClientRect();
	return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)];
};
</script></body></html>`;

interface State {
	clicks: number;
	cursor: string;
	outline: string[];
	/** The style of each box of a region in the layer of the pins. */
	marks: string[];
	/** For each pin: its label, its text, its top and left, its position and its right. */
	pins: string[][];
	/** The top of the first button and of the paragraph, in pixels of the document. */
	tops: number[];
	boxes: Record<string, number[]>;
	/** The loupe: its display, its text and its width. Null when the page made none. */
	loupe: string[] | null;
}

interface Sent {
	got: string;
	data: unknown;
}

const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

/** The box of an element of the page, in its pixels: x, y, w, h. */
const box = async (win: Window, name: string): Promise<[number, number, number, number]> => {
	const b = (await state(win)).boxes[name] as number[];
	return [b[0] as number, b[1] as number, b[2] as number, b[3] as number];
};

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
		body: JSON.stringify({ html: page, files: { "hero.svg": hero } }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 600px; height: 700px; border: 0";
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
			// A page names the size of its frame.
			viewport: { w: 600, h: 700 },
		});
		// The page has a script of its own.
		expect(data<{ live: boolean }>(picks[0]).live).toBe(true);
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
			["Comment 1, pending", "1", `${button - 29}px`, "", "absolute", "4px"],
			["Comment 3, addressed", "✓", `${text - 29}px`, "", "absolute", "4px"],
		]);
		// The page has the elements of c12, of c13 by its path, and of c15. A thread whose element the page cannot find has no box.
		const keys = Object.keys(data<{ boxes: Record<string, unknown> }>(boxes).boxes).sort();
		expect(keys).toEqual(["c12", "c13", "c15"]);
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

	it("a click on a picture gives a point: the natural pixel, the picture of the bundle as the element, and the size of the frame", async () => {
		const win = await open();
		const [x, y] = await box(win, "hero");
		const [pick] = await sent(win, 1, () =>
			win.postMessage({ cmd: "click", at: [x + 206, y + 48] }, "*"),
		);
		expect(pick?.got).toBe("comment.pick");
		const { anchor } = data<{ anchor: Anchor }>(pick);
		expect(anchor.point).toEqual({
			path: "hero.svg",
			natural: { w: 1200, h: 800 },
			x: 412,
			y: 96,
			fx: 412 / 1200,
			fy: 0.12,
		});
		expect(anchor.element).toEqual({
			id: "hero",
			path: "body/img",
			tag: "img",
			text: "",
			box: { x, y, w: 600, h: 400 },
		});
		expect(anchor.viewport).toEqual({ w: 600, h: 700 });
	});

	it("a short move is a click, and a move of 10 px is a region with the pixels of the picture under it", async () => {
		const win = await open();
		const [x, y] = await box(win, "hero");
		const gesture = (dx: number, dy: number) =>
			win.postMessage(
				{
					cmd: "gesture",
					down: [x + 206, y + 48],
					move: [x + 206 + dx, y + 48 + dy],
					up: [x + 206 + dx, y + 48 + dy],
				},
				"*",
			);
		const [click] = await sent(win, 1, () => gesture(3, 0));
		expect(data<{ anchor: Anchor }>(click).anchor.point?.x).toBe(418);
		// The gesture ends with the click of the browser: a drag makes one pick, and that click makes none.
		const [drag] = await sent(win, 2, () => gesture(10, 10), 400);
		const { anchor } = data<{ anchor: Anchor }>(drag);
		expect(anchor.point).toBeUndefined();
		expect(anchor.region).toEqual({ x: x + 206, y: y + 48, w: 10, h: 10 });
		expect(anchor.image).toEqual({
			path: "hero.svg",
			natural: { w: 1200, h: 800 },
			box: { x: 412, y: 96, w: 20, h: 20 },
		});
	});

	it("a drag gives a region with the top elements under it", async () => {
		const win = await open();
		const [fx, fy, , fh] = await box(win, "fields");
		const [ax, ay, aw, ad] = await box(win, "actions");
		const from: [number, number] = [fx - 2, fy - 2];
		const to: [number, number] = [ax + aw + 2, ay + ad + 2];
		const [pick] = await sent(win, 1, () =>
			win.postMessage({ cmd: "gesture", down: from, move: to, up: to }, "*"),
		);
		const { anchor } = data<{ anchor: Anchor }>(pick);
		expect(anchor.region).toEqual({
			x: from[0],
			y: from[1],
			w: to[0] - from[0],
			h: to[1] - from[1],
		});
		// The rows of the form are in the box. Their children are out: their parent is in the box.
		// The form is out: its padding is not in the box.
		expect(anchor.under?.map((u) => [u.path, u.tag, u.text, u.box])).toEqual([
			["body/form/div[1]", "div", "", { x: fx, y: fy, w: aw, h: fh }],
			["body/form/div[2]", "div", "Send", { x: ax, y: ay, w: aw, h: ad }],
		]);
		expect(anchor.image).toBeUndefined();
	});

	it("the loupe follows the pointer over a picture: its text is the pixel, and it hides on leave and on Escape", async () => {
		const win = await open();
		const [x, y] = await box(win, "hero");
		const move = (dx: number, dy: number) =>
			win.postMessage({ cmd: "move", at: [x + dx, y + dy] }, "*");
		move(206, 48);
		await shown(win, (s) => s.loupe?.[0] === "block");
		expect((await state(win)).loupe).toEqual(["block", "412, 96 px", "96px"]);
		move(100, 300);
		await shown(win, (s) => s.loupe?.[1] === "200, 600 px");
		win.postMessage({ cmd: "out", sel: "#hero" }, "*");
		await shown(win, (s) => s.loupe?.[0] === "none");
		move(206, 48);
		await shown(win, (s) => s.loupe?.[0] === "block");
		const [key] = await sent(win, 1, () => win.postMessage({ cmd: "key", key: "Escape" }, "*"));
		expect(key).toEqual({ got: "comment.key", data: { key: "Escape" } });
		await shown(win, (s) => s.loupe?.[0] === "none");
	});

	it("the probe of a canvas viewer keeps the loupe at its size on the screen at the zoom of the canvas, and a probe outside the board hides it", async () => {
		const win = await open();
		const [x, y] = await box(win, "hero");
		const [hit] = await sent(win, 1, () =>
			host(win, "comment.probe", { x: x + 206, y: y + 48, zoom: 0.5 }),
		);
		expect(hit?.got).toBe("comment.hit");
		await shown(win, (s) => s.loupe?.[2] === "192px");
		await sent(win, 1, () => host(win, "comment.probe", { x: -1, y: -1 }));
		await shown(win, (s) => s.loupe?.[0] === "none");
	});

	it("a page with a script sends live, and comment.snapshot gives the state on the screen: the typed value and the open dialog, with no script and no picker", async () => {
		const win = await open();
		win.postMessage({ cmd: "fill" }, "*");
		await wait(100);
		const [snap] = await sent(win, 1, () => host(win, "comment.snapshot"));
		expect(snap?.got).toBe("comment.snapshotted");
		const { html } = data<{ html: string }>(snap);
		expect(html.startsWith("<!doctype html>\n<html")).toBe(true);
		expect(html.endsWith("</body></html>")).toBe(true);
		expect(html).toContain('<input id="field" value="typed">');
		expect(html).toMatch(/<dialog[^>]*\sopen=""/);
		expect(html).not.toContain("<script");
		expect(html).not.toContain("t-comment-pins");
	});

	it("a snapshot over the limit is skipped", () => {
		expect(domSnapshot(document, 10)).toEqual({ skipped: "too_large" });
		expect(domSnapshot(document)).toMatchObject({
			html: expect.stringMatching(/^<!doctype html>\n<html[^>]*>/),
		});
	});

	it("a board answers comment.region with the elements under the box and the pixels of the picture under it", async () => {
		const win = await open();
		const [x, y] = await box(win, "hero");
		const [onPicture] = await sent(win, 1, () =>
			host(win, "comment.region", { box: { x: x + 100, y: y + 50, w: 200, h: 100 } }),
		);
		expect(onPicture?.got).toBe("comment.under");
		expect(data(onPicture)).toEqual({
			under: [],
			image: {
				path: "hero.svg",
				natural: { w: 1200, h: 800 },
				box: { x: 200, y: 100, w: 400, h: 200 },
			},
		});
		const [fx, fy] = await box(win, "fields");
		const [ax, ay, aw, ad] = await box(win, "actions");
		const [onRows] = await sent(win, 1, () =>
			host(win, "comment.region", {
				box: { x: fx - 2, y: fy - 2, w: ax + aw - fx + 4, h: ay + ad - fy + 4 },
			}),
		);
		const under = data<{ under: { path: string }[]; image?: unknown }>(onRows);
		expect(under.under.map((u) => u.path)).toEqual(["body/form/div[1]", "body/form/div[2]"]);
		expect(under.image).toBeUndefined();
	});

	it("point and region pins on a page: the point pin is at the pixel, and the region pin at the top right of the box, which shows when the pin has the focus", async () => {
		const win = await open();
		const [x, y] = await box(win, "hero");
		const pins = [
			{
				id: "c21",
				n: 3,
				state: "pending",
				anchor: {
					point: {
						path: "hero.svg",
						natural: { w: 1200, h: 800 },
						x: 412,
						y: 96,
						fx: 412 / 1200,
						fy: 0.12,
					},
					element: { path: "body/img", tag: "img" },
				},
			},
			{
				id: "c22",
				n: 3,
				state: "pending",
				anchor: { region: { x: 100, y: y + 200, w: 200, h: 50 } },
			},
			// An element by its path alone: the second button of main, by its place.
			{
				id: "c23",
				n: 3,
				state: "open",
				anchor: { element: { path: "body/main/button[2]", tag: "button" } },
			},
		];
		const [boxes] = await sent(win, 1, () => host(win, "comment.pins", { pins }));
		const s = await state(win);
		const [, byId] = await box(win, "byId");
		expect(Object.keys(data<{ boxes: object }>(boxes).boxes)).toEqual(["c21", "c22", "c23"]);
		expect(s.pins).toEqual([
			["Comment 1, pending", "1", `${Math.round(y + 0.12 * 400) - 29}px`, "", "absolute", "4px"],
			["Comment 2, pending", "2", `${y + 200 - 29}px`, "300px", "absolute", "auto"],
			["Comment 3, open", "3", `${byId - 29}px`, "", "absolute", "4px"],
		]);
		const got = data<{ boxes: Record<string, { x: number; y: number; w: number; h: number }> }>(
			boxes,
		).boxes;
		expect(got.c21?.x).toBeCloseTo(x + 206);
		expect(got.c21?.y).toBeCloseTo(y + 48);
		expect(got.c21?.w).toBe(1);
		expect(got.c22).toEqual({ x: 100, y: y + 200, w: 200, h: 50 });
		// The box of the region shows when its pin has the focus.
		expect(s.marks).toEqual([]);
		win.postMessage({ cmd: "focus", sel: ".pin:nth-of-type(2)" }, "*");
		await shown(win, (s) => s.marks.length === 1);
		expect((await state(win)).marks).toEqual([
			`left: 100px; top: ${y + 200}px; width: 200px; height: 50px;`,
		]);
		win.postMessage({ cmd: "focus", sel: ".pin:nth-of-type(2)", blur: true }, "*");
		await shown(win, (s) => s.marks.length === 0);
	});
});
