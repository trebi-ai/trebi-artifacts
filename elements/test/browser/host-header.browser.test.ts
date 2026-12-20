import { userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, inject, it } from "vitest";
import { stream } from "../helpers/live";
import { until } from "../helpers/page";
import { pushFiles } from "../helpers/reload";

// The header of the public host page: the version chip, the mark of the tab, and the Export
// menu. The stand-in daemon serves the export route, with a wait, so a test sees the busy row.

const origin = inject("packServer");
const here = location.origin;
const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

interface Opened {
	win: Window;
	doc: Document;
	reload: string;
}

/** Opens the host page of a config in a frame, around a plain page. */
async function open(config: Record<string, unknown> = {}): Promise<Opened> {
	const pageId = `hh${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${pageId}`, {
		method: "POST",
		body: JSON.stringify({
			html: "<!doctype html><html><body><p>page</p></body></html>",
			files: {},
		}),
	});
	expect(res.status).toBe(200);
	const reload = stream(`r${Math.random().toString(36).slice(2, 8)}`);
	const posted = await fetch(`${here}/__hosts`, {
		method: "POST",
		body: JSON.stringify({
			pack: origin,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			reload: stream(reload),
			title: "Pricing page",
			type: "app",
			frames: false,
			popups: false,
			...config,
		}),
	});
	expect(posted.status).toBe(200);
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 900px; height: 600px; border: 0";
	frames.push(frame);
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${here}/h/${await posted.text()}/`;
	document.body.append(frame);
	await loaded;
	const doc = frame.contentDocument as Document;
	await until(() => !!doc.getElementById("page")?.getAttribute("src"), 10_000);
	return { win: frame.contentWindow as Window, doc, reload };
}

/** The SVG of the mark of the tab. */
const mark = (doc: Document) =>
	decodeURIComponent(
		(doc.getElementById("icon") as HTMLLinkElement).getAttribute("href") ?? "",
	).replace("data:image/svg+xml,", "");
const chip = (doc: Document) => doc.getElementById("chip") as HTMLSpanElement;
const rows = (doc: Document) => [
	...(doc.getElementById("export-menu") as HTMLDivElement).querySelectorAll<HTMLButtonElement>(
		".row",
	),
];
const labels = (doc: Document) => rows(doc).map((r) => r.querySelector(".label")?.textContent);

/** Sends the change until the host page shows it: the stream of a new page connects late. */
async function change(h: Opened, shown: () => boolean): Promise<void> {
	const end = Date.now() + 10_000;
	for (;;) {
		await pushFiles(h.reload, ["index.html"]).catch(() => undefined);
		const until_ = Date.now() + 800;
		while (Date.now() < until_) {
			if (shown()) return;
			await new Promise((r) => setTimeout(r, 20));
		}
		if (Date.now() > end) throw new Error("the change did not reach the host page");
	}
}

describe("the header of the host page", () => {
	it("the tab mark switches from waiting to live", async () => {
		const h = await open({ state: "waiting" });
		expect(h.doc.title).toBe("Waiting · Pricing page");
		expect(mark(h.doc)).toContain('stroke-dasharray="5 4"');
		expect(mark(h.doc)).not.toContain("#1FB386");
		expect(chip(h.doc).textContent).toBe("Live draft");
		expect(chip(h.doc).classList.contains("live")).toBe(true);
		await change(h, () => h.doc.title === "Live · Pricing page");
		expect(mark(h.doc)).toContain('stroke="#1FB386"');
		expect(mark(h.doc)).not.toContain("stroke-dasharray");
		expect(h.doc.getElementById("title")?.textContent).toBe("Pricing page");
		// The chip stays that of a draft.
		expect(chip(h.doc).textContent).toBe("Live draft");
	});

	it("a saved version has no title prefix and the chip says v2 · latest", async () => {
		const h = await open({ state: "saved", n: 2, of: 2 });
		expect(h.doc.title).toBe("Pricing page");
		expect(chip(h.doc).hidden).toBe(false);
		expect(chip(h.doc).textContent).toBe("v2 · latest");
		expect(chip(h.doc).classList.contains("live")).toBe(false);
		expect(mark(h.doc)).toContain('stroke="#5AAEE8"');
		expect(mark(h.doc).match(/<circle/g)).toHaveLength(2);
	});

	it("the Live control shows only with switch, and is pressed on a live draft", async () => {
		const none = await open({ state: "saved", n: 2, of: 2 });
		expect((none.doc.getElementById("live") as HTMLButtonElement).hidden).toBe(true);
		const saved = await open({ state: "saved", n: 2, of: 2, switch: "/live-target" });
		const off = saved.doc.getElementById("live") as HTMLButtonElement;
		expect(off.hidden).toBe(false);
		expect(off.textContent).toBe("Live");
		expect(off.getAttribute("aria-pressed")).toBe("false");
		const draft = await open({ state: "live", n: 1, of: 2, switch: "/saved-target" });
		expect(draft.doc.getElementById("live")?.getAttribute("aria-pressed")).toBe("true");
	});

	it("a click on Live goes to switch with the query and the hash", async () => {
		const h = await open({ state: "saved", n: 2, of: 2, switch: "/live-target" });
		const frame = frames[frames.length - 1] as HTMLIFrameElement;
		h.win.history.replaceState(null, "", "?board=a.html#top");
		const moved = new Promise<void>((resolve) =>
			frame.addEventListener("load", () => resolve(), { once: true }),
		);
		(h.doc.getElementById("live") as HTMLButtonElement).click();
		await moved;
		const at = (frame.contentWindow as Window).location;
		expect(at.pathname + at.search + at.hash).toBe("/live-target?board=a.html#top");
	});

	it("the Export menu works with the keyboard", async () => {
		const h = await open({
			export: { url: `${origin}/__export`, formats: ["pdf", "png", "html"] },
		});
		const btn = h.doc.getElementById("export") as HTMLButtonElement;
		const menu = h.doc.getElementById("export-menu") as HTMLDivElement;
		expect(btn.hidden).toBe(false);
		expect(menu.hidden).toBe(true);
		h.win.focus();
		btn.focus();
		expect(h.doc.activeElement).toBe(btn);
		await userEvent.keyboard("{Enter}");
		await until(() => menu.hidden === false, 5000);
		expect(btn.getAttribute("aria-expanded")).toBe("true");
		expect(labels(h.doc)).toEqual(["PDF", "PNG", "HTML"]);
		expect(h.doc.activeElement).toBe(rows(h.doc)[0]);
		await userEvent.keyboard("{ArrowDown}");
		expect(h.doc.activeElement).toBe(rows(h.doc)[1]);
		await userEvent.keyboard("{ArrowUp}");
		await userEvent.keyboard("{ArrowUp}");
		// The arrows go around the list.
		expect(h.doc.activeElement).toBe(rows(h.doc)[2]);
		await userEvent.keyboard("{Escape}");
		expect(menu.hidden).toBe(true);
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(h.doc.activeElement).toBe(btn);
		expect(menu.querySelector(".row")).toBeNull();
	});

	it("an export saves a file", async () => {
		const h = await open({
			export: { url: `${origin}/__export/slow`, formats: ["pdf", "png", "html"] },
		});
		const saved: { download: string; href: string }[] = [];
		const proto = (h.win as unknown as { HTMLAnchorElement: typeof HTMLAnchorElement })
			.HTMLAnchorElement.prototype;
		const real = proto.click;
		proto.click = function (this: HTMLAnchorElement) {
			saved.push({ download: this.download, href: this.href });
		};
		const before = ((await (await fetch(`${origin}/__export/log`)).json()) as unknown[]).length;
		const btn = h.doc.getElementById("export") as HTMLButtonElement;
		const menu = h.doc.getElementById("export-menu") as HTMLDivElement;
		btn.click();
		await until(() => menu.hidden === false, 5000);
		const row = rows(h.doc)[1] as HTMLButtonElement;
		expect(row.querySelector(".label")?.textContent).toBe("PNG");
		row.click();
		// The route waits: the row is busy, and the other rows stay usable.
		expect(row.getAttribute("aria-busy")).toBe("true");
		expect((row.querySelector(".busy") as HTMLElement).hidden).toBe(false);
		expect((rows(h.doc)[0] as HTMLButtonElement).disabled).toBe(false);
		await until(() => saved.length === 1, 10_000);
		expect(saved[0]?.download).toBe("pricing.png");
		expect(saved[0]?.href.startsWith("blob:")).toBe(true);
		expect(row.getAttribute("aria-busy")).toBeNull();
		// The menu closes after the save, and the route got the format and no board.
		expect(menu.hidden).toBe(true);
		const log = (await (await fetch(`${origin}/__export/log`)).json()) as {
			format: string;
			board: string | null;
		}[];
		expect(log.length).toBe(before + 1);
		expect(log.at(-1)).toEqual({ format: "png", board: null });
		proto.click = real;
	});

	it("an export error shows in the banner", async () => {
		const h = await open({ export: { url: `${origin}/__export/fail`, formats: ["pdf"] } });
		const btn = h.doc.getElementById("export") as HTMLButtonElement;
		const menu = h.doc.getElementById("export-menu") as HTMLDivElement;
		btn.click();
		await until(() => menu.hidden === false, 5000);
		const row = rows(h.doc)[0] as HTMLButtonElement;
		row.click();
		const banner = h.doc.getElementById("banner") as HTMLDivElement;
		await until(() => banner.hidden === false, 10_000);
		expect(banner.textContent).toBe("The export failed: no paper");
		expect(row.getAttribute("aria-busy")).toBeNull();
		// The menu stays open, to try another format.
		expect(menu.hidden).toBe(false);
	});
});
