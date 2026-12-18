import { afterEach, beforeEach, describe, expect, inject, it } from "vitest";
import type { CanvasDoc } from "../../src/canvas/camera";
import { CanvasViewer } from "../../src/canvas/canvas";
import { installDefaults } from "../../src/runtime/theme";
import { until } from "../helpers/page";

// The change stream of a canvas: a new board shows in place, a changed board gets a new
// frame, and the camera does not move. The test plays the host page: it calls apply() with
// the paths of the files event.

const origin = inject("packServer");

const doc = (boards: CanvasDoc["boards"], order?: string[]): CanvasDoc => ({
	v: 3,
	boards,
	order,
});

const page = (title: string): string => `<!doctype html><body><h1>${title}</h1></body>`;

/** Registers or replaces the files of a canvas on the stand-in daemon. */
async function setFiles(id: string, files: Record<string, string>): Promise<void> {
	const res = await fetch(`${origin}/__pages/${id}`, {
		method: "POST",
		body: JSON.stringify({ html: page("index"), files, frames: true }),
	});
	expect(res.status, await res.clone().text()).toBe(200);
}

const hosts: HTMLElement[] = [];
const viewers: CanvasViewer[] = [];

beforeEach(() => installDefaults());
afterEach(() => {
	for (const v of viewers.splice(0)) v.destroy();
	for (const h of hosts.splice(0)) h.remove();
});

/** Makes a viewer on a page of the stand-in daemon, with canvas.json and its boards. */
async function open(files: Record<string, string>, load = true) {
	const id = `cl${Math.random().toString(36).slice(2, 8)}`;
	await setFiles(id, files);
	const el = document.createElement("div");
	el.style.cssText = "width: 1000px; height: 700px;";
	document.body.append(el);
	hosts.push(el);
	const viewer = new CanvasViewer(el, { base: new URL(`${origin}/a/${id}/`) });
	viewers.push(viewer);
	if (load) await viewer.load();
	const root = el.shadowRoot as ShadowRoot;
	const frame = (path: string) =>
		root.querySelector(`[data-board="${path}"] iframe`) as HTMLIFrameElement | null;
	return {
		id,
		viewer,
		root,
		board: (path: string) => root.querySelector(`[data-board="${path}"]`) as HTMLElement | null,
		frame,
		waitFrame: (path: string) => until(() => frame(path), 10_000),
	};
}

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
			"a.html": page("A"),
		});
		await c.viewer.apply(["a.html"]);
		await c.waitFrame("a.html");
		expect(c.board("a.html")?.classList.contains("pd")).toBe(false);
		expect(c.board("a.html")?.textContent).toContain("A");
	});

	it("a changed board gets a new frame and the other frames stay", async () => {
		const c = await open({
			"canvas.json": JSON.stringify(
				doc({
					"a.html": { x: 0, y: 0, w: 400, h: 300 },
					"b.html": { x: 500, y: 0, w: 400, h: 300 },
				}),
			),
			"a.html": page("A1"),
			"b.html": page("B"),
		});
		const a = await c.waitFrame("a.html");
		const b = await c.waitFrame("b.html");
		await setFiles(c.id, {
			"canvas.json": JSON.stringify(
				doc({
					"a.html": { x: 0, y: 0, w: 400, h: 300 },
					"b.html": { x: 500, y: 0, w: 400, h: 300 },
				}),
			),
			"a.html": page("A2"),
			"b.html": page("B"),
		});
		await c.viewer.apply(["a.html"]);
		await until(() => c.frame("a.html") !== a, 10_000);
		expect(c.frame("b.html")).toBe(b);
	});

	it("an empty canvas loads on its first files event", async () => {
		const c = await open({}, true);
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
});
