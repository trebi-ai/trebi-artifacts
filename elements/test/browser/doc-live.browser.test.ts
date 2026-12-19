import { afterEach, describe, expect, it } from "vitest";
import docHtml from "../../src/doc/doc.html?raw";
import type { Probe } from "../helpers/live";
import { live, openHost, probe, settled, stream, waitFor, writePage } from "../helpers/live";
import { pushFiles } from "../helpers/reload";

// The live view of a doc: the viewer page doc.html in the public host page, with a change
// stream. A change of doc.md draws again only the blocks that changed, the frame stays, and the
// Updated pill of the host names the sections. The frames are sandboxed, so the page answers
// the probes of the test through a script of its own.

const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

const uid = () => `dl${Math.random().toString(36).slice(2, 8)}`;

/**
 * The probe of the doc page. It scrolls to a block that the test names by its text, marks a
 * block by its id, and posts the state of the Markdown to top.
 */
const PROBE = `<script>
window.__id = Math.random().toString(36).slice(2);
window.__watch = "";
window.__draws = 0;
const content = () => document.querySelector("t-markdown").shadowRoot.querySelector('[part="content"]');
const find = (text) => [...content().querySelectorAll("p,h1,h2,h3,li")].find((el) => (el.textContent || "").trim().startsWith(text)) || null;
addEventListener("message", (ev) => {
	const d = ev.data;
	if (!d || typeof d.cmd !== "string") return;
	if (d.cmd === "scrollto") scrollTo(0, d.y);
	if (d.cmd === "anchor") {
		window.__watch = d.text;
		const el = find(d.text);
		if (el) scrollTo(0, el.getBoundingClientRect().top + scrollY - d.offset);
	}
	if (d.cmd === "mark") {
		const el = content().querySelector('[data-block="' + d.id + '"]');
		if (el) {
			el.__mark = 1;
			el.addEventListener("draw", () => window.__draws++);
		}
	}
	if (d.cmd !== "probe") return;
	const c = content();
	const el = window.__watch ? find(window.__watch) : null;
	const chart = c.querySelector("t-chart");
	const img = c.querySelector("img");
	top.postMessage({
		probe: "state",
		id: window.__id,
		y: scrollY,
		ring: !!c.querySelector(".live-ring"),
		at: el ? el.getBoundingClientRect().top : null,
		text: c.textContent,
		state: document.querySelector("t-markdown").getAttribute("data-state"),
		marked: [...c.querySelectorAll("[data-block]")].some((b) => b.__mark === 1),
		draws: window.__draws,
		chart: chart ? chart.getAttribute("data-state") : null,
		img: img ? img.getAttribute("src") : null,
	}, "*");
});
top.postMessage({ probe: "loaded", id: window.__id }, "*");
</script>`;

/** The doc page of a test: doc.html with the probe before the end of the body. */
const page = docHtml.replace("</body>", `${PROBE}</body>`);

interface DocProbe extends Probe {
	state: string | null;
	marked: boolean;
	draws: number;
	chart: string | null;
}

/** The state of the doc page, with the fields of its probe. */
const read = (win: Window, ms = 5000) => probe(win, ms) as Promise<DocProbe>;
const still = (win: Window) => settled(win) as Promise<DocProbe>;

async function open(text: string, files: Record<string, string> = {}) {
	const pageId = uid();
	await writePage(pageId, { "index.html": page, "doc.md": text, ...files });
	const reload = `r${Math.random().toString(36).slice(2, 8)}`;
	const host = await openHost(pageId, stream(reload), { type: "doc" });
	frames.push(host.frame);
	const win = host.page().contentWindow as Window;
	const first = await read(win);
	await waitFor(async () => (await read(win)).state === "ready", 10_000);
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
	const opened = { ...host, win, pageId, reload, push, firstId: first.id };
	await live(opened);
	return opened;
}

/** Scrolls so that the block of `text` sits at `offset` px, and reads the place when it settles. */
async function placeAt(h: { win: Window }, text: string, offset = 100): Promise<DocProbe> {
	h.win.postMessage({ cmd: "anchor", text, offset }, "*");
	await waitFor(async () => {
		const p = await read(h.win);
		return p.at !== null && Math.abs((p.at as number) - offset) <= 2 ? p : false;
	}, 10_000);
	return still(h.win);
}

/** Paragraphs below the sections, so that the page can scroll. The sanitizer drops a style attribute. */
const FILLER = Array.from({ length: 40 }, (_, i) => `Filler ${i + 1}.`).join("\n\n");

/** A doc with `count` sections. The paragraph of section 2 is the one that a test changes. */
function sections(count: number, second: string): string {
	let out = "# Title\n\nIntro.\n\n";
	for (let n = 1; n <= count; n++)
		out += `## Section ${n}\n\n${n === 2 ? second : `Text of section ${n}.`}\n\n`;
	return out;
}

const CHART = JSON.stringify({
	mark: "bar",
	x: { field: "day" },
	y: { field: "steps" },
	values: [
		{ day: "Mon", steps: 3 },
		{ day: "Tue", steps: 5 },
	],
});

describe("the live view of a doc", () => {
	it("a doc change patches in place and keeps the scroll", async () => {
		const h = await open(sections(20, "Short text."));
		const first = h.page();
		const before = await placeAt(h, "Section 12");
		await writePage(h.pageId, {
			"index.html": page,
			"doc.md": sections(
				20,
				"A much longer text, so the content below it moves down while the reader stays at the same place.",
			),
		});
		await h.push(["doc.md"]);
		const patched = await waitFor(async () => {
			const p = await read(h.win);
			return p.text?.includes("A much longer text") ? p : false;
		}, 10_000);
		const after = await still(h.win);
		expect(h.page()).toBe(first);
		expect((await read(h.win)).id).toBe(h.firstId);
		expect(patched.state).toBe("ready");
		expect(Math.abs((after.at as number) - (before.at as number))).toBeLessThanOrEqual(2);
	});

	it("the pill names the changed sections and Show jumps to the first one", async () => {
		const two = (pricing: string, limits: string) =>
			`## Pricing\n\n${pricing}\n\n## Limits\n\n${limits}\n\n${FILLER}\n`;
		const h = await open(two("Old pricing.", "Old limits."));
		h.win.postMessage({ cmd: "anchor", text: "New pricing.", offset: 0 }, "*");
		await writePage(h.pageId, { "index.html": page, "doc.md": two("New pricing.", "New limits.") });
		await h.push(["doc.md"]);
		const pill = () => h.doc.getElementById("updated") as HTMLDivElement;
		await waitFor(() => pill().hidden === false, 10_000);
		expect(h.doc.getElementById("updated-text")?.textContent).toBe("Updated · Pricing, Limits");
		h.doc.getElementById("updated-show")?.click();
		await waitFor(async () => (await read(h.win)).ring, 10_000);
		// A smooth scroll takes a moment: read the place when it settles.
		const place = await still(h.win);
		expect(Math.abs(place.at as number)).toBeLessThanOrEqual(2);
	});

	it("a changed image refreshes in place", async () => {
		const doc = `![logo](logo.svg)\n\n${FILLER}\n`;
		const h = await open(doc, { "logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>" });
		const first = h.page();
		expect((await read(h.win)).img).toBe("logo.svg");
		await writePage(h.pageId, {
			"index.html": page,
			"doc.md": doc,
			"logo.svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'/>",
		});
		await h.push(["logo.svg"]);
		const img = await waitFor(async () => {
			const p = await read(h.win);
			return p.img?.includes("v=") ? p : false;
		}, 10_000);
		expect(img.img).toContain("logo.svg?v=");
		expect(h.page()).toBe(first);
	});

	it("a chart keeps its element and its state when another block changes", async () => {
		const doc = (after: string) =>
			`# Chart\n\n\`\`\`t-chart #rev\n${CHART}\n\`\`\`\n\n## After\n\n${after}\n\n${FILLER}\n`;
		const h = await open(doc("Text."));
		h.win.postMessage({ cmd: "mark", id: "rev" }, "*");
		await waitFor(async () => (await read(h.win)).chart === "ready", 20_000);
		const first = h.page();
		await writePage(h.pageId, { "index.html": page, "doc.md": doc("Changed text.") });
		await h.push(["doc.md"]);
		const patched = await waitFor(async () => {
			const p = await read(h.win);
			return p.text?.includes("Changed text.") ? p : false;
		}, 10_000);
		expect(h.page()).toBe(first);
		expect(patched.marked).toBe(true);
		expect(patched.draws).toBe(0);
		expect(patched.chart).toBe("ready");
	});
});
