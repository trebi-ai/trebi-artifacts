import { afterEach, beforeEach, describe, expect, inject, it } from "vitest";
import { type CanvasDoc, centerOn } from "../../src/canvas/camera";
import { type CanvasHost, CanvasViewer } from "../../src/canvas/canvas";
import type { HostEventData, PageEventData } from "../../src/runtime/protocol";
import { installDefaults } from "../../src/runtime/theme";
import { top } from "../helpers/live";
import { until, wait } from "../helpers/page";

// The change stream of a canvas: a new board shows in place, a changed board patches itself in
// its frame and the camera does not move, and only a script change makes a new frame for that
// board. The test plays the host page: it calls apply() with the paths of the files event, and
// it reads what the viewer posts to the host.

const origin = inject("packServer");

const doc = (boards: CanvasDoc["boards"], order?: string[]): CanvasDoc => ({
	v: 3,
	boards,
	order,
});

const page = (title: string): string => `<!doctype html><body><h1>${title}</h1></body>`;

/**
 * The probe of a board page: it answers the test with its text, its script version and the last
 * change that a jump showed, and it presses a key that the test names. The frames are sandboxed, so the test cannot read their DOM: the
 * probe posts to top, as the probe of the live pages does (the test runs in a frame of the runner).
 */
const PROBE = `<script>
window.__jump = null;
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d?.v === "trebi-artifact/1" && d.type === "event" && d.name === "live.jump") window.__jump = (d.data && d.data.target) || null;
	if (d?.cmd === "key") dispatchEvent(new KeyboardEvent("keydown", { key: d.key, bubbles: true, cancelable: true }));
	if (d?.cmd !== "probe") return;
	top.postMessage({ probe: "board", text: document.body ? document.body.textContent : "", ring: !!document.querySelector(".live-ring"), v: window.__v ?? null, jump: window.__jump }, "*");
});
</script>`;

/** A board page as the daemon serves it: with board.js and the probe in the head. */
const board = (title: string, head = ""): string =>
	`<!doctype html><html><head><script type="module" src="/_t/elements@1/board.js"></script>${PROBE}${head}</head><body><h1>${title}</h1></body></html>`;

/** The state of a board page, as its probe reports it. */
interface BoardState {
	text: string;
	ring: boolean;
	v: number | null;
	jump: string | null;
}

/** Reads the state of a board frame through its probe. The probe goes again every 100 ms: a frame that is still loading does not answer. */
function read(f: HTMLIFrameElement | null | undefined, ms = 5000): Promise<BoardState> {
	return new Promise((resolve, reject) => {
		const win = f?.contentWindow;
		if (!win) return reject(new Error("probe: the board has no frame"));
		const done = () => {
			clearTimeout(timer);
			clearInterval(tick);
			top.removeEventListener("message", on);
		};
		const on = (e: MessageEvent) => {
			if (e.source !== win || e.data?.probe !== "board") return;
			done();
			resolve(e.data as BoardState);
		};
		const timer = setTimeout(() => {
			done();
			reject(new Error("probe: the board did not answer"));
		}, ms);
		const tick = setInterval(() => win.postMessage({ cmd: "probe" }, "*"), 100);
		top.addEventListener("message", on);
		win.postMessage({ cmd: "probe" }, "*");
	});
}

/** Reads a board again until its state passes the check. */
async function untilBoard(
	f: HTMLIFrameElement | null | undefined,
	check: (s: BoardState) => boolean,
	ms = 10_000,
): Promise<BoardState> {
	const end = Date.now() + ms;
	for (;;) {
		const s = await read(f, Math.max(200, end - Date.now()));
		if (check(s)) return s;
		if (Date.now() > end) throw new Error(`untilBoard: timeout, last ${JSON.stringify(s)}`);
		await wait(50);
	}
}

/** Registers or replaces the files of a canvas on the stand-in daemon. */
async function setFiles(id: string, files: Record<string, string>): Promise<void> {
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html: page("index"), files, frames: true }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
}

/** A stand-in for the host of the viewer: it records the events of the viewer and sends its own. */
function hostStub() {
	const sent: { name: string; data: unknown }[] = [];
	const listeners = new Map<string, ((data: unknown) => void)[]>();
	const host: CanvasHost = {
		emit: (name, data) => {
			sent.push({ name, data });
		},
		on: (name, fn) => {
			const list = listeners.get(name) ?? [];
			list.push(fn as (data: unknown) => void);
			listeners.set(name, list);
			return () =>
				listeners.set(
					name,
					(listeners.get(name) ?? []).filter((f) => f !== fn),
				);
		},
	};
	return {
		host,
		events: (name: string) => sent.filter((e) => e.name === name),
		send: <N extends keyof HostEventData>(name: N, data: HostEventData[N]) => {
			for (const fn of [...(listeners.get(name) ?? [])]) fn(data);
		},
	};
}

type Sent = { name: string; data: PageEventData["page.patched"] };

const hosts: HTMLElement[] = [];
const viewers: CanvasViewer[] = [];
const stops: (() => void)[] = [];
/** The windows of the frames that said page.live. */
let live: Set<MessageEventSource>;

beforeEach(() => {
	installDefaults();
	live = new Set();
	const onMessage = (e: MessageEvent) => {
		const d = e.data as { v?: unknown; type?: unknown; name?: unknown } | null;
		if (d?.v === "trebi-artifact/1" && d.type === "event" && d.name === "page.live")
			live.add(e.source as MessageEventSource);
	};
	window.addEventListener("message", onMessage);
	stops.push(() => window.removeEventListener("message", onMessage));
});
afterEach(() => {
	for (const s of stops.splice(0)) s();
	for (const v of viewers.splice(0)) v.destroy();
	for (const h of hosts.splice(0)) h.remove();
});

/** Makes a viewer on a page of the stand-in daemon, with canvas.json and its boards. */
async function open(files: Record<string, string>, host: CanvasHost | null = null) {
	const id = `cl${Math.random().toString(36).slice(2, 8)}`;
	await setFiles(id, files);
	const el = document.createElement("div");
	el.style.cssText = "width: 1000px; height: 700px;";
	document.body.append(el);
	hosts.push(el);
	const viewer = new CanvasViewer(el, { base: new URL(`${origin}/a/${id}/`), host });
	viewers.push(viewer);
	await viewer.load();
	const root = el.shadowRoot as ShadowRoot;
	const frame = (path: string) =>
		root.querySelector(`[data-board="${path}"] iframe`) as HTMLIFrameElement | null;
	const stage = () => root.querySelector(".ps iframe") as HTMLIFrameElement | null;
	const mark = (path: string) =>
		root.querySelector(`[data-board="${path}"] .tg`) as HTMLElement | null;
	return {
		id,
		viewer,
		root,
		board: (path: string) => root.querySelector(`[data-board="${path}"]`) as HTMLElement | null,
		frame,
		stage,
		mark,
		waitFrame: (path: string) => until(() => frame(path), 10_000),
		isLive: (f: HTMLIFrameElement) => until(() => live.has(f.contentWindow as Window), 10_000),
	};
}

/** The Interactive tag of the label of a board. */
const tag = (c: { root: ShadowRoot }, path: string) =>
	c.root.querySelector(`[data-board="${path}"] .lb .it`) as HTMLElement | null;

describe("canvas live changes", () => {
	it("a new board shows and the camera stays", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
			"a.html": page("A"),
		});
		const camera = { ...c.viewer.camera };
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({
					"a.html": { x: 0, y: 0, w: 400, h: 300 },
					"b.html": { x: 100, y: 100, w: 300, h: 200 },
				}),
			),
			"a.html": page("A"),
			"b.html": page("B"),
		});
		await c.viewer.apply(["canvas.json", "b.html"]);
		expect(c.board("b.html")).not.toBeNull();
		expect(c.viewer.camera).toEqual(camera);
		await c.waitFrame("b.html");
	});

	it("a board with no file shows Not drawn yet, then a frame", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300, title: "A" } })),
		});
		await until(() => c.board("a.html")?.classList.contains("pd"), 10_000);
		expect(c.board("a.html")?.textContent).toContain("Not drawn yet");
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300, title: "A" } })),
			"a.html": board("A"),
		});
		await c.viewer.apply(["a.html"]);
		const a = await c.waitFrame("a.html");
		await c.isLive(a);
		expect(c.board("a.html")?.classList.contains("pd")).toBe(false);
		expect(c.board("a.html")?.textContent).toContain("A");
	});

	it("a changed board patches in place and the other frames stay", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc({
					"boards/a.html": { x: 0, y: 0, w: 400, h: 300 },
					"b.html": { x: 500, y: 0, w: 400, h: 300 },
				}),
			),
			"boards/a.html": board("A1"),
			"b.html": board("B"),
		});
		const a = await c.waitFrame("boards/a.html");
		const b = await c.waitFrame("b.html");
		await c.isLive(a);
		const camera = { ...c.viewer.camera };
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({
					"boards/a.html": { x: 0, y: 0, w: 400, h: 300 },
					"b.html": { x: 500, y: 0, w: 400, h: 300 },
				}),
			),
			"boards/a.html": board("A2"),
			"b.html": board("B"),
		});
		await c.viewer.apply(["boards/a.html"]);
		await untilBoard(a, (s) => s.text.includes("A2"));
		expect(c.frame("boards/a.html")).toBe(a);
		expect(c.frame("b.html")).toBe(b);
		expect(c.viewer.camera).toEqual(camera);
	});

	it("a script change of a board makes a new frame for that board only", async () => {
		const stub = hostStub();
		const c = await open(
			{
				"canvas.json": JSON.stringify(
					doc({
						"boards/a.html": { x: 0, y: 0, w: 400, h: 300, title: "Cart" },
						"b.html": { x: 500, y: 0, w: 400, h: 300 },
					}),
				),
				"boards/a.html": board("A", "<script>window.__v = 1</script>"),
				"b.html": board("B"),
			},
			stub.host,
		);
		const a = await c.waitFrame("boards/a.html");
		const b = await c.waitFrame("b.html");
		await c.isLive(a);
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({
					"boards/a.html": { x: 0, y: 0, w: 400, h: 300, title: "Cart" },
					"b.html": { x: 500, y: 0, w: 400, h: 300 },
				}),
			),
			"boards/a.html": board("A", "<script>window.__v = 2</script>"),
			"b.html": board("B"),
		});
		await c.viewer.apply(["boards/a.html"]);
		const next = await until(() => {
			const f = c.frame("boards/a.html");
			return f && f !== a ? f : false;
		}, 10_000);
		// The new frame runs the new script.
		await untilBoard(next, (s) => s.v === 2);
		expect(c.frame("boards/a.html")).toBe(next);
		expect(c.frame("b.html")).toBe(b);
		const patched = stub.events("page.patched") as unknown as Sent[];
		expect(patched).toHaveLength(1);
		expect(patched[0]?.data).toEqual({
			board: "boards/a.html",
			changes: [{ kind: "board", label: "Cart", target: "boards/a.html" }],
		});
		// The new frame patches the next change: it said page.live.
		await c.isLive(c.frame("boards/a.html") as HTMLIFrameElement);
	});

	it("a change in Play patches the stage frame", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
			"a.html": board("A1"),
		});
		c.viewer.play("a.html");
		const stage = await until(() => c.stage(), 10_000);
		await c.isLive(stage);
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
			"a.html": board("A2"),
		});
		await c.viewer.apply(["a.html"]);
		await untilBoard(stage, (s) => s.text.includes("A2"));
		expect(c.stage()).toBe(stage);
		expect(c.viewer.playing).toBe("a.html");
	});

	it("Play events still work after a patch of the stage", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc(
					{
						"a.html": { x: 0, y: 0, w: 400, h: 300 },
						"b.html": { x: 500, y: 0, w: 400, h: 300 },
					},
					["a.html", "b.html"],
				),
			),
			"a.html": board("A1"),
			"b.html": board("B"),
		});
		c.viewer.play("a.html");
		const stage = await until(() => c.stage(), 10_000);
		await c.isLive(stage);
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc(
					{
						"a.html": { x: 0, y: 0, w: 400, h: 300 },
						"b.html": { x: 500, y: 0, w: 400, h: 300 },
					},
					["a.html", "b.html"],
				),
			),
			"a.html": board("A2"),
			"b.html": board("B"),
		});
		await c.viewer.apply(["a.html"]);
		await untilBoard(stage, (s) => s.text.includes("A2"));
		// An arrow key in the stage steps Play to the next board; Escape in that stage ends Play.
		const key = (k: string) => c.stage()?.contentWindow?.postMessage({ cmd: "key", key: k }, "*");
		key("ArrowRight");
		await until(() => c.viewer.playing === "b.html", 5000);
		await c.isLive(c.stage() as HTMLIFrameElement);
		key("Escape");
		await until(() => c.viewer.playing === null, 5000);
	});

	it("the pill names the board and Show centers it", async () => {
		const stub = hostStub();
		const aSpec = { x: 0, y: 0, w: 400, h: 300, title: "Cart" };
		const spec = { x: 1200, y: 100, w: 400, h: 300 };
		const c = await open(
			{
				"canvas.json": JSON.stringify(
					doc({
						"a.html": aSpec,
						"b.html": { ...spec, title: "Address" },
					}),
				),
				"a.html": board("A1"),
				"b.html": board("B"),
			},
			stub.host,
		);
		const a = await c.waitFrame("a.html");
		await c.waitFrame("b.html");
		await c.isLive(a);
		expect(c.mark("a.html")?.hidden).toBe(true);
		const before = { ...c.viewer.camera };
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({
					"a.html": aSpec,
					"b.html": { ...spec, title: "Address" },
				}),
			),
			"a.html": board("A2"),
			"b.html": board("B"),
		});
		await c.viewer.apply(["a.html"]);
		const patched = (await until(() => stub.events("page.patched")[0], 10_000)) as Sent;
		expect(patched.data).toEqual({
			board: "a.html",
			changes: [
				{ kind: "board", label: "Cart", target: "a.html" },
				{ kind: "text", label: "A2", target: "c1" },
			],
		});
		expect(c.mark("a.html")?.hidden).toBe(false);
		// A patch does not move the camera.
		expect(c.viewer.camera).toEqual(before);
		// Show on the board that changed: the camera centers it, it gets a ring for a moment,
		// and its frame gets the first change of the patch, with a ring too.
		const view = { w: 1000, h: 700 };
		stub.send("live.jump", { board: "a.html" });
		const atA = centerOn(before, aSpec, view);
		expect(c.viewer.camera).toEqual(atA);
		expect(c.board("a.html")?.style.outline).toContain("2px");
		const shown = await untilBoard(a, (s) => s.jump === "c1" && s.ring, 5000);
		expect(shown.jump).toBe("c1");
		await until(() => c.board("a.html")?.style.outline === "", 5000);
		// Show on another board: the camera centers it, and it gets a ring. The first board goes
		// out of view, so it loses its frame.
		stub.send("live.jump", { board: "b.html" });
		expect(c.viewer.camera).toEqual(centerOn(atA, spec, view));
		expect(c.board("b.html")?.style.outline).toContain("2px");
		await until(() => c.board("b.html")?.style.outline === "", 5000);
	});

	it("a patch ignores the injected board.js tag", async () => {
		const stub = hostStub();
		const html = (v: number) =>
			`<!doctype html><html><head><script type="module" src="/_t/elements@1/board.js?v=${v}"></script></head><body><h1>A</h1></body></html>`;
		const c = await open(
			{
				"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
				"a.html": html(1),
			},
			stub.host,
		);
		const a = await c.waitFrame("a.html");
		await c.isLive(a);
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
			"a.html": html(2),
		});
		await c.viewer.apply(["a.html"]);
		await wait(1000);
		expect(c.frame("a.html")).toBe(a);
		expect(stub.events("page.patched")).toEqual([]);
		expect(c.mark("a.html")?.hidden).toBe(true);
	});

	it("a changed board shows the Updated mark on its label until the pill goes away", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc({ "a.html": { x: 0, y: 0, w: 400, h: 300, title: "Cart" } }),
			),
			"a.html": board("A1"),
		});
		const a = await c.waitFrame("a.html");
		await c.isLive(a);
		const label = c.board("a.html")?.querySelector(".lb") as HTMLElement;
		// The Interactive tag is in the label. The board is static, so the tag is hidden.
		expect(label.textContent).toBe("CartInteractiveUpdated");
		expect(tag(c, "a.html")?.hidden).toBe(true);
		expect(c.mark("a.html")?.hidden).toBe(true);
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({ "a.html": { x: 0, y: 0, w: 400, h: 300, title: "Cart" } }),
			),
			"a.html": board("A2"),
		});
		await c.viewer.apply(["a.html"]);
		await until(() => c.mark("a.html")?.hidden === false, 10_000);
		expect(c.mark("a.html")?.textContent).toBe("Updated");
		await new Promise((r) => setTimeout(r, 8500));
		expect(c.mark("a.html")?.hidden).toBe(true);
	});

	it("an empty canvas loads on its first files event", async () => {
		const c = await open({});
		expect(c.viewer.state).toBe("error");
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
			"a.html": page("A"),
		});
		await c.viewer.apply(["canvas.json", "a.html"]);
		expect(c.viewer.state).toBe("ready");
		expect(c.board("a.html")).not.toBeNull();
		await c.waitFrame("a.html");
	});

	it("a half-written canvas.json keeps the last doc", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(doc({ "a.html": { x: 0, y: 0, w: 400, h: 300 } })),
			"a.html": page("A"),
		});
		const a = c.board("a.html");
		expect(a).not.toBeNull();
		await setFiles(c.id, {
			"canvas.json": '{"boards":',
			"a.html": page("A"),
		});
		await c.viewer.apply(["canvas.json"]);
		expect(c.board("a.html")).toBe(a);
		expect(c.root.querySelectorAll("[data-board]")).toHaveLength(1);
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({
					"a.html": { x: 0, y: 0, w: 400, h: 300 },
					"b.html": { x: 500, y: 0, w: 400, h: 300 },
				}),
			),
			"a.html": page("A"),
			"b.html": page("B"),
		});
		await c.viewer.apply(["canvas.json"]);
		expect(c.board("a.html")).toBe(a);
		expect(c.board("b.html")).not.toBeNull();
	});

	it("a change of is_interactive marks the board in place and the camera stays", async () => {
		const spec = { x: 0, y: 0, w: 400, h: 300, title: "Cart" };
		const files = (on: boolean) => ({
			"canvas.json": JSON.stringify(
				doc({ "a.html": on ? { ...spec, is_interactive: true } : spec }),
			),
			"a.html": page("A"),
		});
		const c = await open(files(false));
		const camera = { ...c.viewer.camera };
		const board = c.board("a.html");
		expect(tag(c, "a.html")?.hidden).toBe(true);
		expect(board?.classList.contains("ix")).toBe(false);
		await setFiles(c.id, files(true));
		await c.viewer.apply(["canvas.json"]);
		expect(tag(c, "a.html")?.hidden).toBe(false);
		expect(board?.classList.contains("ix")).toBe(true);
		expect(board?.getAttribute("aria-label")).toBe("Cart, interactive");
		expect(c.viewer.camera).toEqual(camera);
		await setFiles(c.id, files(false));
		await c.viewer.apply(["canvas.json"]);
		expect(tag(c, "a.html")?.hidden).toBe(true);
		expect(board?.classList.contains("ix")).toBe(false);
		expect(board?.getAttribute("aria-label")).toBe("Cart");
		expect(c.viewer.camera).toEqual(camera);
	});
});
