import { afterEach, describe, expect, it } from "vitest";
import {
	ask,
	live,
	livePage,
	openHost,
	probe,
	settled,
	stream,
	top,
	waitFor,
	writePage,
} from "../helpers/live";
import { pushFiles, setTree, streaming } from "../helpers/reload";

// The public host page of the module with a change stream: a plain page keeps its place when its
// files change, the Updated pill tells what changed, and a change of trebi.json loads the host
// page again. The page of the test loads live.js itself, so the stand-in daemon needs no injection.

const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

const uid = () => `hl${Math.random().toString(36).slice(2, 8)}`;

/** A plain page that loads live.js, scrolls on a message of the test, and answers its probes. */
const page = (body: string, head = "") => livePage(head, body);

async function open(
	html: string,
	files: Record<string, string> = {},
	extra: { ready?: unknown } = {},
) {
	const pageId = uid();
	await writePage(pageId, { "index.html": html, ...files });
	const reload = `r${Math.random().toString(36).slice(2, 8)}`;
	const h = await openHost(pageId, stream(reload), extra);
	frames.push(h.frame);
	const win = h.page().contentWindow as Window;
	await probe(win);
	const push = async (paths: string[]) => {
		const end = Date.now() + 10_000;
		for (;;) {
			try {
				await pushFiles(reload, paths);
				return;
			} catch (err) {
				if (Date.now() > end) throw err;
				await new Promise((r) => setTimeout(r, 50));
			}
		}
	};
	const opened = { ...h, win, pageId, reload, push };
	await live(opened);
	return opened;
}

/** A page with two sections that a test changes. The space below lets Show scroll a change to the top. */
const two = (pricing: string, limits: string) =>
	page(
		`<h2>Pricing</h2><p data-watch data-anchor>${pricing}</p><h2>Limits</h2><p>${limits}</p><div style="height: 1200px"></div>`,
	);

describe("host page live changes", () => {
	it("a page keeps its scroll on files", async () => {
		const h = await open(page('<p>index</p><div style="height: 4000px"></div>'));
		const first = h.page();
		h.win.postMessage({ cmd: "scrollto", y: 800 }, "*");
		await waitFor(async () => (await probe(h.win)).y === 800, 10_000);
		await h.push(["index.html"]);
		// The page patches itself: no new frame, and the same place.
		await new Promise((r) => setTimeout(r, 1200));
		expect(h.page()).toBe(first);
		expect((await probe(h.win)).y).toBe(800);
	});

	it("a hidden page has no stream and patches what it missed when it shows", async () => {
		const h = await open(two("Old pricing.", "Limits."));
		const first = h.page();
		const show = (hidden: boolean) => {
			Object.defineProperty(h.doc, "hidden", { value: hidden, configurable: true });
			h.doc.dispatchEvent(new Event("visibilitychange"));
		};
		// With no tree, the page cannot learn what it missed: it keeps the stream.
		show(true);
		await new Promise((r) => setTimeout(r, 300));
		expect(await streaming(h.reload)).toBe(true);
		await setTree(h.reload, { "index.html": "1" });
		await waitFor(async () => !(await streaming(h.reload)), 10_000);
		await writePage(h.pageId, { "index.html": two("New pricing.", "Limits.") });
		await setTree(h.reload, { "index.html": "2" });
		expect((await probe(h.win)).text).toBe("Old pricing.");
		show(false);
		await waitFor(async () => (await probe(h.win)).text === "New pricing.", 10_000);
		expect(h.page()).toBe(first);
		expect(await streaming(h.reload)).toBe(true);
	});

	it("trebi.json in files loads the host page again", async () => {
		const h = await open(page("<p>index</p>"));
		// A property of the window of the host page is gone when the page loads again.
		const win = h.frame.contentWindow as unknown as { marker?: number };
		win.marker = 1;
		await h.push(["trebi.json"]);
		await waitFor(() => win.marker === undefined, 10_000);
		expect(win.marker).toBeUndefined();
	});

	it("the pill shows the labels and Show jumps", async () => {
		const h = await open(two("Old pricing.", "Old limits."));
		await writePage(h.pageId, { "index.html": two("New pricing.", "New limits.") });
		await h.push(["index.html"]);
		const pill = () => h.doc.getElementById("updated") as HTMLDivElement;
		await waitFor(() => pill().hidden === false, 10_000);
		expect(h.doc.getElementById("updated-text")?.textContent).toBe("Updated · Pricing, Limits");
		h.doc.getElementById("updated-show")?.click();
		await waitFor(async () => (await probe(h.win)).ring, 10_000);
		// A smooth scroll takes a moment: read the place when it settles.
		const place = await settled(h.win);
		expect(Math.abs(place.at as number)).toBeLessThanOrEqual(2);
	});

	it("the pill names a board of a canvas and Show goes to the board", async () => {
		// The page stands in for the canvas viewer, which posts page.patched with the board.
		const script = `<script>
			addEventListener("message", (ev) => {
				const d = ev.data;
				if (d?.cmd === "patched") parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "page.patched", data: { board: "boards/address.html", changes: [{ kind: "board", label: "Address", target: "boards/address.html" }, { kind: "text", label: "Street", target: "c1" }] } }, "*");
				if (d?.v === "trebi-artifact/1" && d.type === "event" && d.name === "live.jump") top.postMessage({ probe: "jump", data: d.data }, "*");
			});
		</script>`;
		const h = await open(page("<h1>Board</h1>", script));
		// The page posts to top, as the probe of a page does: the test runs in a frame of the runner.
		let jumped: unknown = null;
		const onJump = (e: MessageEvent) => {
			if (e.source === h.page().contentWindow && e.data?.probe === "jump") jumped = e.data.data;
		};
		top.addEventListener("message", onJump);
		h.win.postMessage({ cmd: "patched" }, "*");
		const pill = () => h.doc.getElementById("updated") as HTMLDivElement;
		await waitFor(() => pill().hidden === false, 10_000);
		expect(h.doc.getElementById("updated-text")?.textContent).toBe("Updated · Address");
		try {
			h.doc.getElementById("updated-show")?.click();
			await waitFor(() => jumped, 10_000);
		} finally {
			top.removeEventListener("message", onJump);
		}
		expect(jumped).toEqual({ board: "boards/address.html" });
	});

	it("the close button and Escape hide the pill", async () => {
		const h = await open(two("Old pricing.", "Old limits."));
		const pill = () => h.doc.getElementById("updated") as HTMLDivElement;
		await writePage(h.pageId, { "index.html": two("New pricing.", "Old limits.") });
		await h.push(["index.html"]);
		await waitFor(() => pill().hidden === false, 10_000);
		h.doc.getElementById("updated-close")?.click();
		expect(pill().hidden).toBe(true);
		await writePage(h.pageId, { "index.html": two("Newer pricing.", "Old limits.") });
		await h.push(["index.html"]);
		await waitFor(() => pill().hidden === false, 10_000);
		h.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		expect(pill().hidden).toBe(true);
	});

	it("the pill goes away after 8 s", async () => {
		const h = await open(two("Old pricing.", "Old limits."));
		const pill = () => h.doc.getElementById("updated") as HTMLDivElement;
		await writePage(h.pageId, { "index.html": two("New pricing.", "New limits.") });
		await h.push(["index.html"]);
		await waitFor(() => pill().hidden === false, 10_000);
		await new Promise((r) => setTimeout(r, 8500));
		expect(pill().hidden).toBe(true);
	});

	it("a remount restores by element", async () => {
		const body = (extra: string, script: string) =>
			page(
				// The page is taller than the frame, so the reader can scroll to the anchor.
				`${extra}<h2>Top</h2><p>One.</p><p>Two.</p><p>Three.</p><p>Four.</p><p>Five.</p><p>Six.</p><p>Seven.</p><p>Eight.</p><p>Nine.</p><p>Ten.</p><div data-anchor style="height: 40px">Anchor</div><p>After.</p><div style="height: 1500px"></div><script>${script}</script>`,
			);
		const h = await open(body("", "window.__v = 1;"));
		const first = h.page();
		const before = await ask(h.win, "anchor");
		expect(before.at).not.toBeNull();
		// A block above the view, and a change of a script: the page asks for a new frame.
		await writePage(h.pageId, {
			"index.html": body(
				"<h2>Added above</h2><p>A whole new block above the reader.</p>",
				"window.__v = 2;",
			),
		});
		await h.push(["index.html"]);
		await waitFor(() => h.page() !== first, 10_000);
		const next = h.page().contentWindow as Window;
		// The new frame restores the place when its lazy chunk loads: read it when it settles.
		const after = await settled(next);
		expect(Math.abs((after.at as number) - (before.at as number))).toBeLessThanOrEqual(2);
	});

	it("the theme reaches the page after a patch", async () => {
		const ready = {
			v: "trebi-artifact/1",
			type: "ready",
			artifact: { id: "a1", version: 1, title: "T", type: "page" },
			capabilities: [],
			viewer: { kind: "owner", id: "o1" },
		};
		const h = await open(two("Old pricing.", "Old limits."), {}, { ready });
		await writePage(h.pageId, { "index.html": two("New pricing.", "Old limits.") });
		await h.push(["index.html"]);
		await waitFor(() => h.doc.getElementById("updated")?.hidden === false, 10_000);
		const themed = await waitFor(async () => {
			const p = await ask(h.win, "hello");
			return p.theme !== "" ? p.theme : false;
		}, 10_000);
		expect(["light", "dark"]).toContain(themed);
	});
});
