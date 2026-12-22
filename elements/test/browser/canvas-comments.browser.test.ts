import { afterEach, beforeEach, describe, expect, inject, it, vi } from "vitest";
import { toCanvas } from "../../src/canvas/anchors";
import type { CanvasDoc } from "../../src/canvas/camera";
import { CanvasViewer } from "../../src/canvas/canvas";
import type { Anchor, DOMSnapshot } from "../../src/runtime/protocol";
import { PROTOCOL } from "../../src/runtime/protocol";
import { installDefaults } from "../../src/runtime/theme";
import { FakeHost } from "../helpers/host";
import { until, wait } from "../helpers/page";

// The comment mode of the canvas viewer: the probe of the board under the pointer, the pick with
// its board, the pins on their boards, and the keys. The board is a page with board.js, so it
// answers the probes with the picker chunk. The test plays the host with a FakeHost.

const origin = inject("packServer");
const board = "welcome.html";
/** A board page as the daemon serves it: board.js, a button at a known place, a picture, a menu that is hidden until a command, and a probe. The probe posts canvas.close on a command, opens the menu on another, posts the state of the page to top, and posts each event of the viewer to top. */
const page = `<!doctype html><html><head><script type="module" src="/_t/elements@1/board.js"></script></head><body style="margin:0">
<button data-oid="cta" style="position:absolute;left:20px;top:20px;width:100px;height:40px">Go</button>
<img id="pic" src="data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%27300%27%20height%3D%27200%27%2F%3E" style="position:absolute;left:200px;top:100px;width:150px;height:100px" alt="">
<nav id="menu" hidden style="position:absolute;left:20px;top:80px;width:100px;height:60px;background:#eee">Menu</nav>
<script>
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d?.cmd === "close") parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "canvas.close" }, "*");
	if (d?.cmd === "menu") document.querySelector("#menu").hidden = false;
	if (d?.cmd === "pick") parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "comment.pick", data: d.data }, "*");
	if (d?.cmd === "anchored") parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "comment.anchored", data: d.data }, "*");
	if (d?.cmd === "state") {
		const loupe = document.querySelector("t-comment-loupe");
		top.postMessage({ board: {
			loupe: loupe ? [getComputedStyle(loupe).display, loupe.shadowRoot.querySelector("output").textContent, loupe.style.width] : null,
			menuHidden: document.querySelector("#menu").hidden,
		} }, "*");
	}
	if (d?.v === "trebi-artifact/1" && d.type === "event") top.postMessage({ host: d.name, data: d.data }, "*");
});
</script></body></html>`;
const doc: CanvasDoc = {
	v: 3,
	boards: { [board]: { x: 0, y: 0, w: 400, h: 300 } },
	order: [board],
};
/** The box of the button in the pixels of the board. */
const box = { x: 20, y: 20, w: 100, h: 40 };

const els: HTMLElement[] = [];
const viewers: CanvasViewer[] = [];

beforeEach(() => installDefaults());
afterEach(() => {
	for (const v of viewers.splice(0)) v.destroy();
	for (const e of els.splice(0)) e.remove();
});

interface Opened {
	viewer: CanvasViewer;
	host: FakeHost;
	root: ShadowRoot;
	board: HTMLElement;
	/** The frame of the board on the canvas. Null when the board is too narrow for one. */
	frame: HTMLIFrameElement | null;
	/** The pins in the box of the board. */
	pins(): HTMLElement[];
}

/** Opens a canvas with one board. `narrow` gives the board no frame. `doc` replaces the canvas: its boards load the same page, and the opened board is the first of its order. */
async function open({ narrow = false, doc: canvas = doc } = {}): Promise<Opened> {
	const id = `cc${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({
			html: "<!doctype html><body>index</body>",
			files: {
				"canvas.json": JSON.stringify(canvas),
				...Object.fromEntries(Object.keys(canvas.boards).map((p) => [p, page])),
			},
			frames: true,
		}),
	});
	expect(res.status, await res.clone().text()).toBe(200);
	const el = document.createElement("div");
	el.style.cssText = "width: 1000px; height: 700px;";
	document.body.append(el);
	els.push(el);
	const host = new FakeHost([]);
	const viewer = new CanvasViewer(el, {
		base: new URL(`${origin}/a/${id}/`),
		host: host.runtime,
		minFrameWidth: narrow ? 10_000 : 160,
	});
	viewers.push(viewer);
	await viewer.load();
	await viewer.framesLoaded();
	const root = el.shadowRoot as ShadowRoot;
	const first = (canvas.order ?? Object.keys(canvas.boards))[0] as string;
	const boardEl = root.querySelector(`[data-board="${first}"]`) as HTMLElement;
	return {
		viewer,
		host,
		root,
		board: boardEl,
		frame: boardEl.querySelector("iframe"),
		pins: () => [...boardEl.querySelectorAll<HTMLElement>(".pn")],
	};
}

/** The window that the pages of the boards post their probes to: the test can be in a frame of the runner. */
const top = window.top ?? window;

/** The events of a name that the frames of the viewer got in the next 600 ms, as the pages post them to top. */
const hostEvents = (name: string) =>
	new Promise<{ data: unknown }[]>((resolve) => {
		const got: { data: unknown }[] = [];
		const on = (e: MessageEvent) => {
			if (e.data?.host === name) got.push({ data: e.data.data });
		};
		top.addEventListener("message", on);
		setTimeout(() => {
			top.removeEventListener("message", on);
			resolve(got);
		}, 600);
	});

/** The state of the page of a frame, from its probe. */
const boardState = (
	frame: HTMLIFrameElement,
): Promise<{ loupe: string[] | null; menuHidden: boolean }> =>
	new Promise((resolve) => {
		const on = (e: MessageEvent) => {
			if (!e.data?.board || e.source !== frame.contentWindow) return;
			top.removeEventListener("message", on);
			resolve(e.data.board);
		};
		top.addEventListener("message", on);
		frame.contentWindow?.postMessage({ cmd: "state" }, "*");
	});

/** The canvas point of a client point of the viewport. */
const canvasPoint = (c: Opened, p: { clientX: number; clientY: number }) => {
	const v = (c.root.querySelector(".vp") as HTMLElement).getBoundingClientRect();
	return toCanvas(c.viewer.camera, { x: p.clientX - v.left, y: p.clientY - v.top });
};

/** The value, or the test fails with the reason. */
function defined<T>(value: T | undefined, what: string): T {
	if (value === undefined) throw new Error(what);
	return value;
}

/** A pointer of a test is not active: the capture of the viewer does nothing. */
const noCapture = (c: Opened): void => {
	const vp = c.root.querySelector(".vp") as HTMLElement;
	vi.spyOn(vp, "setPointerCapture").mockImplementation(() => undefined);
	vi.spyOn(vp, "hasPointerCapture").mockReturnValue(false);
};

/** A pointer move on the ground of the canvas, at its bottom right. */
const groundMove = (c: Opened): void =>
	pointer(c.root.querySelector(".vp") as HTMLElement, "pointermove", {
		clientX: 990,
		clientY: 690,
	});

/** Each number of a box is within a pixel of the one wanted: the camera zooms by a number that is not whole. */
const closeBox = (
	got: { x: number; y: number; w: number; h: number },
	want: Record<string, number>,
) => {
	for (const k of ["x", "y", "w", "h"] as const)
		expect(Math.abs(got[k] - (want[k] ?? 0)), k).toBeLessThanOrEqual(1);
};

/** The region of a drag from a to b, in the pixels of the canvas, as the viewer rounds it. */
const region = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
	x: Math.round(Math.min(a.x, b.x)),
	y: Math.round(Math.min(a.y, b.y)),
	w: Math.round(Math.abs(a.x - b.x)),
	h: Math.round(Math.abs(a.y - b.y)),
});

/** The point of a place of the board on the screen. */
function at(frame: HTMLIFrameElement, x: number, y: number): { clientX: number; clientY: number } {
	const r = frame.getBoundingClientRect();
	return {
		clientX: r.left + (x * r.width) / frame.offsetWidth,
		clientY: r.top + (y * r.height) / frame.offsetHeight,
	};
}

/** A pointer event of a real pointer: it bubbles and it crosses the shadow root of the viewer up to its host. */
function pointer(el: Element, type: string, p: { clientX: number; clientY: number }): void {
	el.dispatchEvent(
		new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, ...p }),
	);
}

/** For each pin: its center less the corner at the top right of the box of its element, and its size on the screen. A pin on its board gives a center within a pixel of the corner, and 20 px. */
function fromCorner(c: Opened): [number, number, number][] {
	const frame = c.frame as HTMLIFrameElement;
	const r = frame.getBoundingClientRect();
	const corner = {
		x: r.left + ((box.x + box.w) * r.width) / frame.offsetWidth,
		y: r.top + (box.y * r.height) / frame.offsetHeight,
	};
	return c.pins().map((p) => {
		const q = p.getBoundingClientRect();
		return [q.left + q.width / 2 - corner.x, q.top + q.height / 2 - corner.y, q.width];
	});
}

/** Each pin sits on the corner of its element, at 20 px. */
function onBoards(c: Opened): void {
	for (const [dx, dy, width] of fromCorner(c)) {
		expect(Math.abs(dx)).toBeLessThanOrEqual(1);
		expect(Math.abs(dy)).toBeLessThanOrEqual(1);
		expect(width).toBeCloseTo(20, 0);
	}
}

const keys = (c: Opened, key: string) =>
	c.host.sent("event", "comment.key").filter((f) => (f.data as { key: string }).key === key);

/** Turns comment mode on and waits for the chunk of the viewer: its hint element is there. */
async function modeOn(c: Opened): Promise<void> {
	c.host.send("comment.mode", { on: true });
	await until(() => c.root.querySelector(".ht") !== null);
}

/** Posts canvas.close from the frame of Play. */
const closeFromBoard = (c: Opened) =>
	(c.root.querySelector(".ps iframe") as HTMLIFrameElement).contentWindow?.postMessage(
		{ cmd: "close" },
		"*",
	);

describe("comment mode of the canvas viewer", () => {
	it("a click with no motion on a board sends a probe to its frame, and the pick goes to the host with the board. A double-click does not start Play", async () => {
		const c = await open();
		const frame = c.frame as HTMLIFrameElement;
		await modeOn(c);
		const p = at(frame, box.x + 50, box.y + 20);
		pointer(c.board, "pointerdown", p);
		pointer(c.board, "pointerup", p);
		await until(() => c.host.sent("event", "comment.pick").length === 1);
		const { data } = c.host.sent("event", "comment.pick")[0] as unknown as {
			data: { anchor: { element: Record<string, unknown>; board: string } };
		};
		expect(data.anchor).toEqual({
			board,
			element: { oid: "cta", path: "button", tag: "button", text: "Go", box },
		});
		c.board.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, ...p }));
		await wait(100);
		expect(c.viewer.playing).toBeNull();
		// Out of comment mode, the same double-click starts Play.
		c.host.send("comment.mode", { on: false });
		await wait(100);
		c.board.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, ...p }));
		await until(() => c.viewer.playing === board);
	});

	it("a pointer move over a board probes its frame, and the hit outlines the element in the box of the board", async () => {
		const c = await open();
		const frame = c.frame as HTMLIFrameElement;
		await modeOn(c);
		pointer(c.board, "pointermove", at(frame, box.x + 50, box.y + 20));
		await until(() => c.board.querySelector(".hb") !== null);
		const hit = (c.board.querySelector(".hb") as HTMLElement).style;
		expect([hit.left, hit.top, hit.width, hit.height]).toEqual([
			`${box.x}px`,
			`${box.y}px`,
			`${box.w}px`,
			`${box.h}px`,
		]);
		// The pointer on the ground of the canvas: the outline goes.
		(c.root.querySelector(".vp") as HTMLElement).dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerId: 1, clientX: 990, clientY: 690 }),
		);
		await until(() => c.board.querySelector(".hb") === null);
	});

	it("a board with no frame shows the hint to zoom in, and a click on it sends no pick", async () => {
		const c = await open({ narrow: true });
		expect(c.frame).toBeNull();
		await modeOn(c);
		const r = c.board.getBoundingClientRect();
		const p = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
		pointer(c.board, "pointermove", p);
		await until(() => c.root.querySelector(".ht")?.hasAttribute("hidden") === false);
		expect((c.root.querySelector(".ht") as HTMLElement).textContent).toBe("Zoom in to comment");
		pointer(c.board, "pointerdown", p);
		pointer(c.board, "pointerup", p);
		await wait(200);
		expect(c.host.sent("event", "comment.pick")).toEqual([]);
	});

	it("pins stay on their board through a zoom and a pan, a pin with no stored box takes the box that the frame answers, a resolved thread and a thread missing in this version have no pin, and a changed thread of an older version has a tag", async () => {
		const c = await open();
		const element = { oid: "cta", tag: "button" };
		await modeOn(c);
		c.host.send("comment.pins", {
			pins: [
				{ id: "c1", n: 1, state: "pending", anchor: { board, element: { ...element, box } } },
				{ id: "c2", n: 1, state: "addressed", anchor: { board, element } },
				{ id: "c3", n: 1, state: "resolved", anchor: { board, element } },
				{
					id: "c4",
					n: 1,
					state: "open",
					anchor: { board, element },
					match: { version: 2, status: "missing", check: "source" },
				},
				{
					id: "c5",
					n: 1,
					num: 5,
					state: "open",
					anchor: { board, element: { ...element, box } },
					match: { version: 2, status: "changed", changes: ["text"], check: "source" },
				},
			],
		});
		await until(() => c.pins().length === 3);
		// The second pin gets the box of its element from the frame: each one sits on the same corner.
		await until(() => {
			onBoards(c);
			return true;
		});
		expect(c.pins().map((p) => p.textContent)).toEqual(["1", "✓", "5"]);
		// The tag of the thread of v1 sits under its pin.
		const tag = c.board.querySelector(".pt") as HTMLElement;
		expect([tag.textContent, tag.style.left, tag.style.top]).toEqual([
			"▲ from v1",
			`${box.x + box.w}px`,
			`${box.y}px`,
		]);
		const zoom = c.viewer.camera.zoom;
		c.viewer.zoomBy(2);
		c.viewer.panBy(120, 60);
		expect(c.viewer.camera.zoom).toBeGreaterThan(zoom);
		onBoards(c);
		// The mode ends: the pins go.
		c.host.send("comment.mode", { on: false });
		await until(() => c.pins().length === 0);
	});

	it("a board that measured the anchors of its pins sends comment.anchored, and the viewer forwards the reports to the host with the board on each anchor", async () => {
		const c = await open();
		await modeOn(c);
		c.frame?.contentWindow?.postMessage(
			{
				cmd: "anchored",
				data: {
					reports: [
						{
							comment_id: "c1",
							status: "changed",
							changes: ["box"],
							anchor: { element: { tag: "button" } },
						},
					],
				},
			},
			"*",
		);
		await until(() => c.host.sent("event", "comment.anchored").length === 1);
		expect(c.host.sent("event", "comment.anchored")[0]?.data).toEqual({
			reports: [
				{
					comment_id: "c1",
					status: "changed",
					changes: ["box"],
					anchor: { board, element: { tag: "button" } },
				},
			],
		});
	});

	it("a drag makes a region, not a pan: the viewer sends comment.region to the frame of the board, and the pick has the box in the pixels of the board with the elements under it", async () => {
		const c = await open();
		const frame = c.frame as HTMLIFrameElement;
		noCapture(c);
		await modeOn(c);
		const before = c.viewer.camera;
		// The drag covers the button of the board, from its (130, 70) to its (8, 8).
		const from = at(frame, 130, 70);
		const to = at(frame, 8, 8);
		pointer(c.board, "pointerdown", from);
		pointer(c.board, "pointermove", to);
		await until(() => c.root.querySelector(".sf > .rb") !== null);
		pointer(c.board, "pointerup", to);
		await until(() => c.host.sent("event", "comment.pick").length === 1);
		expect(c.viewer.camera).toEqual(before);
		expect(c.root.querySelector(".sf > .rb")).toBeNull();
		const { data } = c.host.sent("event", "comment.pick")[0] as unknown as {
			data: { anchor: Anchor };
		};
		expect(data.anchor.board).toBe(board);
		closeBox(data.anchor.region as { x: number; y: number; w: number; h: number }, {
			x: 8,
			y: 8,
			w: 122,
			h: 62,
		});
		expect(data.anchor.under).toEqual([
			{ oid: "cta", path: "button", tag: "button", text: "Go", box },
		]);
		// Out of comment mode, the same drag pans.
		c.host.send("comment.mode", { on: false });
		await until(() => (c.root.host as HTMLElement).hasAttribute("data-comment") === false);
		pointer(c.board, "pointerdown", from);
		pointer(c.board, "pointermove", { clientX: from.clientX - 80, clientY: from.clientY - 40 });
		pointer(c.board, "pointerup", { clientX: from.clientX - 80, clientY: from.clientY - 40 });
		expect(c.viewer.camera.x).toBe(before.x - 80);
		expect(c.viewer.camera.y).toBe(before.y - 40);
	});

	it("a click on the empty canvas gives a canvas anchor with the nearest board, and a drag that meets no board gives a canvas anchor at the middle of its box", async () => {
		const c = await open();
		noCapture(c);
		await modeOn(c);
		const vp = c.root.querySelector(".vp") as HTMLElement;
		// The ground at the bottom right of the canvas.
		const ground = { clientX: 990, clientY: 690 };
		pointer(vp, "pointerdown", ground);
		pointer(vp, "pointerup", ground);
		await until(() => c.host.sent("event", "comment.pick").length === 1);
		const first = c.host.sent("event", "comment.pick")[0]?.data as { anchor: Anchor };
		expect(first.anchor).toEqual({ canvas: canvasPoint(c, ground), near: board });
		// A drag on the ground, past the 4 px that make a drag.
		const far = { clientX: 940, clientY: 640 };
		pointer(vp, "pointerdown", ground);
		pointer(vp, "pointermove", far);
		pointer(vp, "pointerup", far);
		await until(() => c.host.sent("event", "comment.pick").length === 2);
		const r = region(canvasPoint(c, ground), canvasPoint(c, far));
		expect(c.host.sent("event", "comment.pick")[1]?.data).toEqual({
			anchor: { canvas: { x: r.x + r.w / 2, y: r.y + r.h / 2 }, near: board },
		});
	});

	it("a click on the label of a board gives a board anchor, and Enter on a board that has the focus gives one too", async () => {
		const c = await open();
		noCapture(c);
		await modeOn(c);
		const label = c.board.querySelector(".lb") as HTMLElement;
		const p = { clientX: 10, clientY: 10 };
		pointer(label, "pointerdown", p);
		pointer(label, "pointerup", p);
		await until(() => c.host.sent("event", "comment.pick").length === 1);
		expect(c.host.sent("event", "comment.pick")[0]?.data).toEqual({ anchor: { board } });
		// The label takes the pointer in comment mode only.
		expect(getComputedStyle(label).pointerEvents).toBe("auto");
		c.board.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Enter",
				bubbles: true,
				cancelable: true,
				composed: true,
			}),
		);
		await until(() => c.host.sent("event", "comment.pick").length === 2);
		expect(c.host.sent("event", "comment.pick")[1]?.data).toEqual({ anchor: { board } });
		// Enter in comment mode does not start Play.
		expect(c.viewer.playing).toBeNull();
		c.host.send("comment.mode", { on: false });
		await until(() => getComputedStyle(label).pointerEvents === "none");
	});

	it("a drag over two boards picks the board with the larger overlap, and clamps the box to it", async () => {
		const two: CanvasDoc = {
			v: 3,
			boards: {
				"a.html": { x: 0, y: 0, w: 400, h: 300 },
				"b.html": { x: 300, y: 0, w: 400, h: 300 },
			},
			order: ["a.html", "b.html"],
		};
		const c = await open({ doc: two });
		noCapture(c);
		await modeOn(c);
		// From canvas (150, 100) to canvas (600, 200): 250 by 100 on a.html, 300 by 100 on b.html.
		const a = c.root.querySelector('[data-board="a.html"]') as HTMLElement;
		const b = c.root.querySelector('[data-board="b.html"]') as HTMLElement;
		const fa = a.querySelector("iframe") as HTMLIFrameElement;
		const fb = b.querySelector("iframe") as HTMLIFrameElement;
		const p = (f: HTMLIFrameElement, x: number, y: number) => at(f, x, y);
		const from = p(fa, 150, 100);
		// The end is on b.html, at its own (300, 200), which is canvas (600, 200).
		const to = p(fb, 300, 200);
		const asked = hostEvents("comment.region");
		pointer(a, "pointerdown", from);
		pointer(b, "pointermove", to);
		pointer(b, "pointerup", to);
		// The region goes to the frame of b.html, with the box in its pixels.
		const wanted = { x: 0, y: 100, w: 300, h: 100 };
		const sent = defined((await asked)[0], "the viewer sends no region to the frame of the board");
		closeBox((sent.data as { box: typeof wanted }).box, wanted);
		await until(() => c.host.sent("event", "comment.pick").length === 1);
		const { anchor } = defined(c.host.sent("event", "comment.pick")[0], "the host got no pick")
			.data as { anchor: Anchor };
		expect(anchor.board).toBe("b.html");
		closeBox(anchor.region as { x: number; y: number; w: number; h: number }, wanted);
		// No element of the board is fully in the region: the anchor has no under.
		expect(anchor.under).toBeUndefined();
	});

	it("the pointer over a picture of a board sends the zoom of the canvas with the probe, and the loupe of the board keeps its size on the screen", async () => {
		const c = await open();
		const frame = c.frame as HTMLIFrameElement;
		await modeOn(c);
		// The picture of the board is at (200, 100), 150 by 100: the pixel at its middle is (249, 149) in its natural size of 300 by 200.
		// The width of the loupe in CSS pixels of the board: 96 screen pixels at the zoom of the canvas.
		const width = (zoom: number) => async () =>
			(await boardState(frame)).loupe?.[2] !== undefined &&
			Math.abs(Number.parseFloat((await boardState(frame)).loupe?.[2] ?? "") - 96 / zoom) < 0.01;
		const zoom = c.viewer.camera.zoom;
		pointer(c.board, "pointermove", at(frame, 275, 150));
		await until(width(zoom));
		expect((await boardState(frame)).loupe?.slice(0, 2)).toEqual(["block", "150, 100 px"]);
		c.viewer.zoomBy(0.5 / zoom);
		expect(c.viewer.camera.zoom).toBeCloseTo(0.5, 5);
		pointer(c.board, "pointermove", at(frame, 260, 140));
		await until(width(0.5));
		// The pointer goes to the ground: the loupe of the board goes.
		groundMove(c);
		await until(async () => (await boardState(frame)).loupe?.[0] === "none");
	});

	it("Play snapshot: an interactive board sends a copy of its DOM with the pick, with the state on the screen, and a static board sends none", async () => {
		const cases: [string, boolean, boolean][] = [
			["an interactive board", true, true],
			["a static board", false, false],
		];
		for (const [name, interactive, snapshot] of cases) {
			const doc: CanvasDoc = {
				v: 3,
				boards: { [board]: { x: 0, y: 0, w: 400, h: 300, is_interactive: interactive } },
				order: [board],
			};
			const c = await open({ doc });
			await modeOn(c);
			c.viewer.play(board);
			const stage = c.root.querySelector(".ps iframe") as HTMLIFrameElement;
			await new Promise<void>((r) => stage.addEventListener("load", () => r(), { once: true }));
			// The frame gets the mode at its load: its chunk is there when the menu opens.
			stage.contentWindow?.postMessage({ cmd: "menu" }, "*");
			await until(async () => (await boardState(stage)).menuHidden === false);
			const asked = hostEvents("comment.snapshot");
			// The frame of Play picks: the menu is open on the screen, but not in its file.
			const element = { path: "nav", tag: "nav" };
			stage.contentWindow?.postMessage(
				{ cmd: "pick", data: { anchor: { element }, live: true } },
				"*",
			);
			await until(() => c.host.sent("event", "comment.pick").length === 1);
			expect((await asked).length, name).toBe(snapshot ? 1 : 0);
			const { anchor, snapshot: copy } = defined(
				c.host.sent("event", "comment.pick")[0],
				"the host got no pick",
			).data as { anchor: Anchor; snapshot?: DOMSnapshot };
			// The board, and no viewport of a page.
			expect(anchor, name).toEqual({ element, board });
			if (!snapshot) {
				expect(copy, name).toBeUndefined();
				continue;
			}
			expect(copy?.board, name).toBe(board);
			expect(copy?.viewport, name).toEqual({ w: 400, h: 300 });
			expect(copy?.html, name).toContain('<nav id="menu" style=');
			expect(copy?.html, name).not.toContain(" hidden");
			expect(copy?.html, name).not.toContain("<script");
		}
	});

	it("each new frame of Play gets the mode: at the start of Play, and after a step to the next board", async () => {
		const spec = { y: 0, w: 400, h: 300 };
		const doc: CanvasDoc = {
			v: 3,
			boards: { [board]: { x: 0, ...spec }, "next.html": { x: 500, ...spec } },
			order: [board, "next.html"],
		};
		const c = await open({ doc });
		await modeOn(c);
		for (const move of [() => c.viewer.play(board), () => c.viewer.step(1)]) {
			const modes = hostEvents("comment.mode");
			move();
			expect(await modes).toEqual([{ data: { on: true } }]);
		}
		expect(c.viewer.playing).toBe("next.html");
	});

	it("c reaches the host once, and in comment mode Escape ends the mode first: Play stays, also when a board in Play sends canvas.close", async () => {
		const c = await open();
		const vp = c.root.querySelector(".vp") as HTMLElement;
		vp.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true, cancelable: true }));
		await until(() => keys(c, "c").length === 1);
		c.host.send("comment.mode", { on: true });
		await until(() => c.root.querySelector(".ht") !== null);
		// The chunk is loaded: it takes the key, and the viewer sends it once.
		vp.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true, cancelable: true }));
		await until(() => keys(c, "c").length === 2);
		expect(c.host.sent("event", "comment.key").map((f) => f.data)).toEqual([
			{ key: "c" },
			{ key: "c" },
		]);
		// Play: the frame of the stage gets the mode at its load. A probe that it answers shows that its chunk is there.
		c.viewer.play(board);
		const stage = c.root.querySelector(".ps iframe") as HTMLIFrameElement;
		await new Promise<void>((r) => stage.addEventListener("load", () => r(), { once: true }));
		for (let i = 0; i < 50 && !c.board.querySelector(".hb"); i++) {
			stage.contentWindow?.postMessage(
				{
					v: PROTOCOL,
					type: "event",
					name: "comment.probe",
					data: { x: box.x + 50, y: box.y + 20 },
				},
				"*",
			);
			await wait(100);
		}
		expect(c.board.querySelector(".hb")).not.toBeNull();
		(c.root.querySelector(".pl") as HTMLElement).dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
				composed: true,
			}),
		);
		await until(() => keys(c, "Escape").length === 1);
		expect(c.viewer.playing).toBe(board);
		closeFromBoard(c);
		await until(() => keys(c, "Escape").length === 2);
		expect(c.viewer.playing).toBe(board);
		// Out of comment mode, the same message ends Play.
		c.host.send("comment.mode", { on: false });
		await until(() => c.root.querySelector(".hb") === null);
		closeFromBoard(c);
		await until(() => c.viewer.playing === null);
	});
});
