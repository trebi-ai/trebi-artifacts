import { afterEach, beforeEach, describe, expect, inject, it, vi } from "vitest";
import type { CanvasDoc } from "../../src/canvas/camera";
import { CanvasViewer } from "../../src/canvas/canvas";
import { PROTOCOL } from "../../src/runtime/protocol";
import { installDefaults } from "../../src/runtime/theme";
import { FakeHost } from "../helpers/host";
import { until, wait } from "../helpers/page";

// The comment mode of the canvas viewer: the probe of the board under the pointer, the pick with
// its board, the pins on their boards, and the keys. The board is a page with board.js, so it
// answers the probes with the picker chunk. The test plays the host with a FakeHost.

const origin = inject("packServer");
const board = "welcome.html";
/** A board page as the daemon serves it: board.js, a button at a known place, and a probe that posts canvas.close on a command. */
const page = `<!doctype html><html><head><script type="module" src="/_t/elements@1/board.js"></script></head><body style="margin:0">
<button data-oid="cta" style="position:absolute;left:20px;top:20px;width:100px;height:40px">Go</button>
<script>
addEventListener("message", (ev) => {
	if (ev.data?.cmd === "close") parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "canvas.close" }, "*");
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

/** Opens a canvas with one board. `narrow` gives the board no frame. */
async function open({ narrow = false } = {}): Promise<Opened> {
	const id = `cc${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({
			html: "<!doctype html><body>index</body>",
			files: { "canvas.json": JSON.stringify(doc), [board]: page },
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
	const boardEl = root.querySelector(`[data-board="${board}"]`) as HTMLElement;
	return {
		viewer,
		host,
		root,
		board: boardEl,
		frame: boardEl.querySelector("iframe"),
		pins: () => [...boardEl.querySelectorAll<HTMLElement>(".pn")],
	};
}

/** The point of a place of the board on the screen. */
function at(frame: HTMLIFrameElement, x: number, y: number): { clientX: number; clientY: number } {
	const r = frame.getBoundingClientRect();
	return {
		clientX: r.left + (x * r.width) / frame.offsetWidth,
		clientY: r.top + (y * r.height) / frame.offsetHeight,
	};
}

function pointer(el: Element, type: string, p: { clientX: number; clientY: number }): void {
	el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...p }));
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
			element: { oid: "cta", path: "body/button", tag: "button", text: "Go", box },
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

	it("pins stay on their board through a zoom and a pan, a pin with no stored box takes the box that the frame answers, and a resolved thread has no pin", async () => {
		const c = await open();
		const element = { oid: "cta", tag: "button" };
		await modeOn(c);
		c.host.send("comment.pins", {
			pins: [
				{ id: "c1", n: 1, state: "pending", anchor: { board, element: { ...element, box } } },
				{ id: "c2", n: 1, state: "addressed", anchor: { board, element } },
				{ id: "c3", n: 1, state: "resolved", anchor: { board, element } },
			],
		});
		await until(() => c.pins().length === 2);
		// The second pin gets the box of its element from the frame: both sit on the same corner.
		await until(() => {
			onBoards(c);
			return true;
		});
		expect(c.pins().map((p) => p.textContent)).toEqual(["1", "✓"]);
		const zoom = c.viewer.camera.zoom;
		c.viewer.zoomBy(2);
		c.viewer.panBy(120, 60);
		expect(c.viewer.camera.zoom).toBeGreaterThan(zoom);
		onBoards(c);
		// The mode ends: the pins go.
		c.host.send("comment.mode", { on: false });
		await until(() => c.pins().length === 0);
	});

	it("a drag still pans, and it sends no pick", async () => {
		const c = await open();
		const frame = c.frame as HTMLIFrameElement;
		// A pointer of a test is not active: the capture of the viewer does nothing.
		const vp = c.root.querySelector(".vp") as HTMLElement;
		vi.spyOn(vp, "setPointerCapture").mockImplementation(() => undefined);
		vi.spyOn(vp, "hasPointerCapture").mockReturnValue(false);
		await modeOn(c);
		const before = c.viewer.camera;
		const p = at(frame, 200, 150);
		pointer(c.board, "pointerdown", p);
		pointer(c.board, "pointermove", { clientX: p.clientX - 80, clientY: p.clientY - 40 });
		pointer(c.board, "pointerup", { clientX: p.clientX - 80, clientY: p.clientY - 40 });
		expect(c.viewer.camera.x).toBe(before.x - 80);
		expect(c.viewer.camera.y).toBe(before.y - 40);
		await wait(200);
		expect(c.host.sent("event", "comment.pick")).toEqual([]);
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
