import { afterEach, describe, expect, it } from "vitest";
import { planPatch } from "../../src/live/patch";
import {
	ask,
	live,
	livePage,
	makeHost,
	openHost,
	probe,
	stream,
	waitFor,
	writePage,
} from "../helpers/live";
import { pushFiles } from "../helpers/reload";

// The live patch of a plain page: the page fetches its own new HTML and changes only the parts
// that differ. The page of a test answers the probes of the test with its state.

const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

const uid = () => `lp${Math.random().toString(36).slice(2, 8)}`;

/** A page with `count` sections. The paragraph of section 3 is the one that a test changes. */
function sections(count: number, changed: string, head = "", before = ""): string {
	let body = before;
	for (let n = 1; n <= count; n++)
		body += `<h2>Section ${n}</h2><p${n === 3 ? " data-watch" : ""}>${
			n === 3 ? changed : `Text of section ${n}.`
		}</p>`;
	body += '<div data-anchor style="height: 40px">Anchor</div>';
	for (let n = 1; n <= count; n++) body += `<p>After ${n}.</p>`;
	return livePage(head, body);
}

async function push(reload: string, paths: string[]): Promise<void> {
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
}

/** Opens a page with its host page, and waits until the page answers a probe. */
async function open(
	html: string,
	files: Record<string, string> = {},
	extra: { ready?: unknown } = {},
) {
	const pageId = uid();
	await writePage(pageId, { "index.html": html, ...files });
	const reload = `r${Math.random().toString(36).slice(2, 8)}`;
	const host = await openHost(pageId, stream(reload), extra);
	frames.push(host.frame);
	const win = host.page().contentWindow as Window;
	await probe(win);
	const opened = { ...host, win, reload, pageId, push: (paths: string[]) => push(reload, paths) };
	await live(opened);
	return opened;
}

describe("the live patch of a page", () => {
	it("a text change patches one block and keeps the scroll", async () => {
		const h = await open(sections(20, "Short text."));
		const first = h.page();
		const before = await ask(h.win, "anchor");
		expect(before.at).not.toBeNull();
		const after = sections(
			20,
			"A much longer text, so the content below it moves down while the reader stays at the same place.",
		);
		await writePage(h.pageId, { "index.html": after });
		await h.push(["index.html"]);
		const patched = await waitFor(async () => {
			const p = await probe(h.win);
			return p.text?.startsWith("A much longer") ? p : false;
		}, 10_000);
		expect(patched.at).not.toBeNull();
		expect(Math.abs((patched.at as number) - (before.at as number))).toBeLessThanOrEqual(2);
		expect(h.page()).toBe(first);
	});

	it("a script-made node outside the change stays", async () => {
		const made = `<script>const m = document.createElement("div"); m.id = "made"; m.textContent = "made"; document.body.append(m);</script>`;
		const h = await open(sections(8, "Short text.", "", made));
		const first = h.page();
		expect((await probe(h.win)).made).toBe(true);
		// The source keeps the script, so the diff is the one block: the node that the script made stays.
		await writePage(h.pageId, { "index.html": sections(8, "Changed text.", "", made) });
		await h.push(["index.html"]);
		const patched = await waitFor(async () => {
			const p = await probe(h.win);
			return p.text === "Changed text." ? p : false;
		}, 10_000);
		expect(patched.made).toBe(true);
		expect(h.page()).toBe(first);
	});

	it("a stylesheet change swaps the link", async () => {
		const head = '<link rel="stylesheet" href="a.css">';
		const h = await open(sections(6, "Text.", head), { "a.css": "body { color: rgb(1, 2, 3); }" });
		const first = h.page();
		expect((await probe(h.win)).color).toBe("rgb(1, 2, 3)");
		await writePage(h.pageId, {
			"index.html": sections(6, "Text.", head),
			"a.css": "body { color: rgb(4, 5, 6); }",
		});
		await h.push(["a.css"]);
		await waitFor(async () => (await probe(h.win)).color === "rgb(4, 5, 6)", 10_000);
		expect(h.page()).toBe(first);
	});

	it("an image change refreshes the source", async () => {
		const body = '<img src="logo.svg" alt="logo">';
		const h = await open(livePage("", body), {
			"logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
		});
		const first = h.page();
		expect((await probe(h.win)).img).toBe("logo.svg");
		await writePage(h.pageId, {
			"index.html": livePage("", body),
			"logo.svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'/>",
		});
		await h.push(["logo.svg"]);
		const img = await waitFor(async () => {
			const p = await probe(h.win);
			return p.img?.includes("v=") ? p.img : false;
		}, 10_000);
		expect(img).toContain("logo.svg?v=");
		expect(h.page()).toBe(first);
	});

	it("an inline script change asks for a remount", async () => {
		const page = (text: string) =>
			livePage("", `<p data-watch>${text}</p><script>window.__inline = ${text.length};</script>`);
		const h = await open(page("one"));
		const first = h.page();
		const firstId = (await probe(h.win)).id;
		await writePage(h.pageId, { "index.html": page("three") });
		await h.push(["index.html"]);
		await waitFor(() => h.page() !== first, 10_000);
		const next = h.page().contentWindow as Window;
		expect((await probe(next)).id).not.toBe(firstId);
	});

	it("a .js change asks for a remount", async () => {
		const head = '<script src="app.js"></script>';
		const h = await open(livePage(head, "<p data-watch>page</p>"), {
			"app.js": "window.__app = 1;",
		});
		const first = h.page();
		await writePage(h.pageId, {
			"index.html": livePage(head, "<p data-watch>page</p>"),
			"app.js": "window.__app = 2;",
		});
		await h.push(["app.js"]);
		await waitFor(() => h.page() !== first, 10_000);
	});

	it("a change before page.live remounts once", async () => {
		// The page loads live.js late, so the change comes before it says page.live.
		const late = `<!doctype html><html><head></head><body><p>index</p><script>setTimeout(() => {
			const s = document.createElement("script");
			s.type = "module";
			s.src = "/_t/elements@1/live.js";
			document.head.append(s);
		}, 1500);</script></body></html>`;
		const pageId = uid();
		await writePage(pageId, { "index.html": late });
		const reload = `r${Math.random().toString(36).slice(2, 8)}`;
		const hostId = await makeHost(pageId, stream(reload));
		const frame = document.createElement("iframe");
		frames.push(frame);
		frame.style.cssText = "width: 900px; height: 600px; border: 0";
		frame.src = `${location.origin}/h/${hostId}/`;
		document.body.append(frame);
		// The change comes as soon as the stream is up, before the page says page.live.
		await push(reload, ["index.html"]);
		const doc = frame.contentDocument as Document;
		const first = await waitFor(() => doc.getElementById("page"), 10_000);
		await waitFor(() => doc.getElementById("page") !== first, 10_000);
		const second = doc.getElementById("page") as HTMLIFrameElement;
		// The new frame says page.live, and the page then patches itself: no second new frame.
		await new Promise((r) => setTimeout(r, 2500));
		expect(doc.getElementById("page")).toBe(second);
		await push(reload, ["index.html"]);
		await new Promise((r) => setTimeout(r, 800));
		expect(doc.getElementById("page")).toBe(second);
	});

	it("planPatch labels", () => {
		const doc = (html: string) =>
			new DOMParser().parseFromString(
				`<!doctype html><html><body>${html}</body></html>`,
				"text/html",
			);
		const before = doc("<h2>Pricing</h2><p>Old.</p><h3>Limits</h3><p>Gone.</p><img src='a.png'>");
		const after = doc("<h2>Pricing</h2><p>New.</p><h3>Limits</h3><img src='a.png'>");
		const plan = planPatch(before, after, () => false);
		expect(plan.remount).toBe(false);
		expect(plan.changes.map((c) => c.label)).toEqual(["Pricing", "Limits"]);
		const long = "A heading that goes on and on and on and on and on and on past forty characters";
		const plan2 = planPatch(
			doc(`<h2>${long}</h2><p>a</p>`),
			doc(`<h2>${long}</h2><p>b</p>`),
			() => false,
		);
		expect(plan2.changes[0]?.label).toBe(long.slice(0, 40));
		const plan3 = planPatch(
			doc("<p>a</p><img src='a.png'>"),
			doc("<p>a</p><img src='b.png'>"),
			() => false,
		);
		expect(plan3.changes.map((c) => c.label)).toEqual(["Image"]);
	});
});
