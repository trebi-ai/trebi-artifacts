import { page, server, userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, inject, it } from "vitest";
import { stream } from "../helpers/live";
import { until } from "../helpers/page";
import { pushFiles, pushTimeline } from "../helpers/reload";

// The version picker of the public host page: a page that follows the newest state, a fixed page,
// the pill, the menu, and the two functions that freeze a view. The host page is on the origin of
// the test runner, so a test reads its header. The page of the artifact is on the origin of the
// pack server: it posts each event that it gets to top, where the test reads it.

const origin = inject("packServer");
const here = location.origin;
const top = window.top ?? window;
const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

const at = "2026-12-21T10:00:00Z";
const versions = [
	{ n: 5, at, by: "browser", label: "snapshot" },
	{ n: 4, at: "2026-12-21T09:00:00Z", by: "you" },
	{ n: 3, at: "2026-12-21T08:00:00Z", by: "you" },
];
/** The newest state has two files that differ from v5. */
const inProgress = { versions, changed: 2 };
/** The newest state is v5. */
const saved = { versions, changed: 0 };
/** v4 is the newest version. */
const upTo4 = [versions[1] as (typeof versions)[number], versions[2] as (typeof versions)[number]];
const routes = {
	version_url: "/v/{n}",
	latest_url: "/latest",
	snapshot: `${here}/__snapshot`,
};

const plainPage = "<!doctype html><html><body><p>page</p></body></html>";
/** A page that says page.live and posts each event of the host to top. */
const livePage = `<!doctype html><html><head><script>
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d?.v === "trebi-artifact/1" && d.type === "event") top.postMessage({ host: d.name, data: d.data }, "*");
});
parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "page.live", data: { patch: true } }, "*");
</script></head><body><p>page</p></body></html>`;

interface HostWindow extends Window {
	trebiHost: { freezeAt(n: number): void; snapshotNow(): Promise<number> };
}

interface Opened {
	win: HostWindow;
	doc: Document;
	frame: HTMLIFrameElement;
	reload: string;
	/** The id of the host page: its address is /h/<id>/. */
	id: string;
}

/** The next load of the frame. */
function moved(frame: HTMLIFrameElement): Promise<void> {
	return new Promise((resolve) => frame.addEventListener("load", () => resolve(), { once: true }));
}

/**
 * Opens the host page of a config around a page. With `box`, the frame shows its header only
 * (`height`, 34 px by default), and it goes into `box` with a label.
 */
async function open(
	config: Record<string, unknown>,
	html = plainPage,
	box?: { root: HTMLElement; label: string; height?: number },
): Promise<Opened> {
	const pageId = `hv${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${pageId}`, {
		method: "POST",
		body: JSON.stringify({ html, files: {} }),
	});
	expect(res.status).toBe(200);
	const reload = `r${Math.random().toString(36).slice(2, 8)}`;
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
	if (box) {
		frame.style.cssText = `width: 480px; height: ${box.height ?? 34}px; border: 0`;
		const label = document.createElement("p");
		label.textContent = box.label;
		box.root.append(label, frame);
	} else {
		frame.style.cssText = "width: 900px; height: 600px; border: 0";
		document.body.append(frame);
	}
	frames.push(frame);
	const loaded = moved(frame);
	const id = await posted.text();
	frame.src = `${here}/h/${id}/`;
	await loaded;
	const doc = frame.contentDocument as Document;
	await until(() => !!doc.getElementById("page")?.getAttribute("src"), 10_000);
	return { win: frame.contentWindow as HostWindow, doc, frame, reload, id };
}

const el = <T extends HTMLElement>(doc: Document, id: string): T => doc.getElementById(id) as T;
const pickerText = (doc: Document) => el<HTMLElement>(doc, "versions-text").textContent ?? "";
const sinceText = (doc: Document) => el<HTMLElement>(doc, "since-text").textContent ?? "";
const pageFrame = (doc: Document) => el<HTMLIFrameElement>(doc, "page");

/** The SVG of the mark of the tab. */
const mark = (doc: Document) =>
	decodeURIComponent(el<HTMLLinkElement>(doc, "icon").getAttribute("href") ?? "").replace(
		"data:image/svg+xml,",
		"",
	);

/** Sends the event until the stream of the page takes it. A new page connects late, and the push answers 404 until then. */
async function deliver(event: () => Promise<void>): Promise<void> {
	const end = Date.now() + 10_000;
	for (;;) {
		try {
			await event();
			return;
		} catch (err) {
			if (Date.now() > end) throw err;
			await new Promise((r) => setTimeout(r, 50));
		}
	}
}

/** Sends the event again and again until the header shows it. A new page connects late. */
async function send(event: () => Promise<void>, shown: () => boolean): Promise<void> {
	const end = Date.now() + 10_000;
	for (;;) {
		await deliver(event);
		const until_ = Date.now() + 800;
		while (Date.now() < until_) {
			if (shown()) return;
			await new Promise((r) => setTimeout(r, 20));
		}
		if (Date.now() > end) throw new Error("the event did not reach the host page");
	}
}

/** Reads the events that the page of the host gets, while `run` goes. */
async function eventsOf(run: () => Promise<void>): Promise<{ host: string; data: unknown }[]> {
	const got: { host: string; data: unknown }[] = [];
	const onHost = (e: MessageEvent) => {
		if (e.data?.host) got.push(e.data as { host: string; data: unknown });
	};
	top.addEventListener("message", onHost);
	try {
		await run();
	} finally {
		top.removeEventListener("message", onHost);
	}
	return got;
}

/** Sends one files event to the page and gives the events that the page got in the 500 ms after it. */
async function filesEvent(h: Opened): Promise<{ host: string; data: unknown }[]> {
	return eventsOf(async () => {
		await deliver(() => pushFiles(h.reload, ["index.html"]));
		await new Promise((r) => setTimeout(r, 500));
	});
}

describe("the version picker of the host page", () => {
	it("a page that follows sends files.changed to a live frame, and a timeline changes the picker and the tab", async () => {
		const h = await open(
			{
				state: "live",
				timeline: inProgress,
				follow: true,
				...routes,
			},
			livePage,
		);
		await until(() => pickerText(h.doc) === "Latest · in progress", 10_000);
		expect(h.doc.title).toBe("In progress · Pricing page");
		expect(mark(h.doc)).toContain('stroke="#1FB386"');
		expect(el<HTMLElement>(h.doc, "chip").hidden).toBe(true);
		expect(el<HTMLElement>(h.doc, "versions").classList.contains("progress")).toBe(true);
		expect(el<HTMLElement>(h.doc, "to-latest").hidden).toBe(true);
		expect(el<HTMLElement>(h.doc, "since").hidden).toBe(true);
		// The page can patch itself, so it gets the live script.
		expect(pageFrame(h.doc).getAttribute("src")).toContain("live=1");
		const first = pageFrame(h.doc);
		const got = await filesEvent(h);
		expect(got.at(-1)).toEqual({ host: "files.changed", data: { paths: ["index.html"] } });
		expect(pageFrame(h.doc)).toBe(first);
		// A save makes the newest state a saved version.
		await send(
			() => pushTimeline(h.reload, saved),
			() => pickerText(h.doc) === "Latest · v5",
		);
		expect(h.doc.title).toBe("Pricing page");
		expect(mark(h.doc)).toContain('stroke="#5AAEE8"');
		expect(el<HTMLElement>(h.doc, "versions").classList.contains("progress")).toBe(false);
	});

	it("a fixed page sends nothing to its frame on files, shows the pill at load and after a timeline, and Show goes to the latest page", async () => {
		const h = await open({ state: "saved", n: 5, timeline: inProgress, ...routes }, livePage);
		await until(() => sinceText(h.doc) === "2 changes since v5", 10_000);
		expect(pickerText(h.doc)).toBe("v5 · latest");
		// The newest state is in progress, so the tab says so on the fixed page too.
		expect(h.doc.title).toBe("In progress · Pricing page");
		expect(el<HTMLElement>(h.doc, "since").hidden).toBe(false);
		expect(el<HTMLElement>(h.doc, "to-latest").hidden).toBe(true);
		expect(el<HTMLButtonElement>(h.doc, "since-show").textContent).toBe("Show");
		expect(pageFrame(h.doc).getAttribute("src")).not.toContain("live=1");
		const first = pageFrame(h.doc);
		// The stream sends the files. The page said page.live, but a fixed page keeps its frame.
		const got = await filesEvent(h);
		expect(got.filter((g) => g.host === "files.changed")).toEqual([]);
		expect(pageFrame(h.doc)).toBe(first);
		await send(
			() => pushTimeline(h.reload, { versions, changed: 3 }),
			() => sinceText(h.doc) === "3 changes since v5",
		);
		await send(
			() => pushTimeline(h.reload, saved),
			() => el<HTMLElement>(h.doc, "since").hidden,
		);
		await send(
			() => pushTimeline(h.reload, { versions, changed: 1 }),
			() => sinceText(h.doc) === "1 change since v5",
		);
		// Show goes to the latest page with the query and the hash of the page.
		h.win.history.replaceState(null, "", "?board=a.html#top");
		const loaded = moved(h.frame);
		el<HTMLButtonElement>(h.doc, "since-show").click();
		await loaded;
		const at = h.frame.contentWindow as Window;
		expect(at.location.pathname + at.location.search + at.location.hash).toBe(
			"/latest?board=a.html#top",
		);
	});

	it("freezeAt goes to the page of a version with the query and the hash, and does nothing with no version address", async () => {
		const h = await open({ state: "live", timeline: inProgress, follow: true, ...routes });
		h.win.history.replaceState(null, "", "?board=b.html&comment=1#top");
		const loaded = moved(h.frame);
		h.win.trebiHost.freezeAt(5);
		await loaded;
		const at = h.frame.contentWindow as Window;
		expect(at.location.pathname + at.location.search + at.location.hash).toBe(
			"/v/5?board=b.html&comment=1#top",
		);
		const none = await open({ state: "live", timeline: inProgress, follow: true });
		none.win.trebiHost.freezeAt(5);
		await new Promise((r) => setTimeout(r, 500));
		expect((none.frame.contentWindow as Window).location.pathname).toBe(`/h/${none.id}/`);
	});

	it("snapshotNow posts {} to the snapshot route and gives the number of the version", async () => {
		const log = async () => (await (await fetch(`${here}/__snapshot/log`)).json()) as string[];
		const h = await open({ timeline: saved, follow: true, ...routes });
		const before = (await log()).length;
		expect(await h.win.trebiHost.snapshotNow()).toBe(5);
		expect((await log()).slice(before)).toEqual(["{}"]);
		// The message of an error envelope of the host is the message of the error.
		const failing = await open({
			timeline: saved,
			follow: true,
			...routes,
			snapshot: `${here}/__snapshot/fail`,
		});
		await expect(failing.win.trebiHost.snapshotNow()).rejects.toThrow(
			"The draft has no content yet.",
		);
		const none = await open({ timeline: saved, follow: true, ...routes, snapshot: undefined });
		await expect(none.win.trebiHost.snapshotNow()).rejects.toThrow(
			"The page has no snapshot route.",
		);
	});

	it("with no latest address, the pill has no Show button, and the picker has only the versions", async () => {
		const h = await open({ n: 5, timeline: inProgress, version_url: "/v/{n}" });
		await until(() => sinceText(h.doc) === "2 changes since v5", 10_000);
		expect(el<HTMLButtonElement>(h.doc, "since-show").hidden).toBe(true);
		expect(el<HTMLButtonElement>(h.doc, "to-latest").hidden).toBe(true);
		const menu = el<HTMLDivElement>(h.doc, "versions-menu");
		el<HTMLButtonElement>(h.doc, "versions").click();
		await until(() => menu.hidden === false, 5000);
		expect([...menu.querySelectorAll(".label")].map((l) => l.textContent)).toEqual([
			"v5 · snapshot",
			"v4",
			"v3",
		]);
	});

	it("an old version says v3 · old, and Go to latest goes to the latest page", async () => {
		const h = await open({ state: "saved", n: 3, timeline: saved, ...routes });
		await until(() => pickerText(h.doc) === "v3 · old", 10_000);
		const go = el<HTMLButtonElement>(h.doc, "to-latest");
		expect(go.hidden).toBe(false);
		expect(go.textContent).toBe("Go to latest");
		expect(el<HTMLElement>(h.doc, "since").hidden).toBe(true);
		h.win.history.replaceState(null, "", "?board=a.html");
		const loaded = moved(h.frame);
		go.click();
		await loaded;
		const at = h.frame.contentWindow as Window;
		expect(at.location.pathname + at.location.search).toBe("/latest?board=a.html");
	});

	it("a page with a timeline has the picker in place of the chip and of the Live control", async () => {
		const h = await open({
			state: "saved",
			n: 2,
			of: 5,
			switch: "/live-target",
			timeline: saved,
			follow: true,
			...routes,
		});
		await until(() => pickerText(h.doc) === "Latest · v5", 10_000);
		expect(el<HTMLElement>(h.doc, "chip").hidden).toBe(true);
		expect(el<HTMLElement>(h.doc, "chip").textContent).toBe("");
		expect(el<HTMLElement>(h.doc, "live").hidden).toBe(true);
		expect(h.doc.title).toBe("Pricing page");
	});

	it("the menu opens with Enter and with Space, moves with the arrows, closes with Escape, and a click on a row goes to its page", async () => {
		const h = await open({ state: "saved", n: 5, timeline: saved, ...routes });
		await until(() => pickerText(h.doc) === "v5 · latest", 10_000);
		const btn = el<HTMLButtonElement>(h.doc, "versions");
		const menu = el<HTMLDivElement>(h.doc, "versions-menu");
		const rows = () => [...menu.querySelectorAll<HTMLAnchorElement>(".row")];
		const labels = () => rows().map((r) => r.querySelector(".label")?.textContent);
		expect(menu.hidden).toBe(true);
		h.win.focus();
		btn.focus();
		expect(h.doc.activeElement).toBe(btn);
		await userEvent.keyboard("{Enter}");
		await until(() => menu.hidden === false, 5000);
		expect(btn.getAttribute("aria-expanded")).toBe("true");
		expect(labels()).toEqual(["Latest", "v5 · snapshot", "v4", "v3"]);
		expect(rows()[0]?.querySelector(".ring")?.classList.contains("progress") ?? false).toBe(false);
		expect(rows()[1]?.getAttribute("aria-current")).toBe("page");
		expect(rows()[1]?.getAttribute("href")).toBe(`${here}/v/5`);
		// The focus is on the row of the open page. The arrows move, and they go around the list.
		expect(h.doc.activeElement).toBe(rows()[1]);
		await userEvent.keyboard("{ArrowDown}");
		expect(h.doc.activeElement).toBe(rows()[2]);
		await userEvent.keyboard("{ArrowUp}");
		expect(h.doc.activeElement).toBe(rows()[1]);
		await userEvent.keyboard("{ArrowUp}");
		expect(h.doc.activeElement).toBe(rows()[0]);
		await userEvent.keyboard("{Escape}");
		expect(menu.hidden).toBe(true);
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		expect(h.doc.activeElement).toBe(btn);
		expect(menu.querySelector(".row")).toBeNull();
		// Space opens the menu again. The rows take the query and the hash of the page as they are then.
		h.win.history.replaceState(null, "", "?board=a.html#top");
		await userEvent.keyboard(" ");
		await until(() => menu.hidden === false, 5000);
		// A click on a row goes to its page.
		const loaded = moved(h.frame);
		rows()[2]?.click();
		await loaded;
		const at = h.frame.contentWindow as Window;
		expect(at.location.pathname + at.location.search + at.location.hash).toBe(
			"/v/4?board=a.html#top",
		);
	});

	it("the header of a page in its four states", async () => {
		// The window of a test is 414 by 896 px. The picture needs more width, and a height that holds the open menu.
		await page.viewport(560, 780);
		const box = document.createElement("div");
		box.style.cssText =
			"display: grid; gap: 12px; width: 480px; padding: 12px; background: #f4f5f7";
		box.style.font = "13px system-ui";
		document.body.append(box);
		const four = { versions: upTo4, changed: 0 };
		/** Opens a header in the picture and waits until its page is out of the loading state: the overlay hides the bar until then. */
		const state = async (label: string, config: Record<string, unknown>, height?: number) => {
			const h = await open({ ...config, ...routes }, plainPage, { root: box, label, height });
			await until(
				() => pickerText(h.doc) !== "" && el<HTMLElement>(h.doc, "progress").hidden,
				10_000,
			);
			return h;
		};
		try {
			await state("Latest · in progress", {
				state: "live",
				timeline: { versions: upTo4, changed: 2 },
				follow: true,
			});
			await state("Latest · v4", { state: "saved", timeline: four, follow: true });
			await state("v4 · latest with the pill", { n: 4, timeline: { versions: upTo4, changed: 2 } });
			await state("v3 · old", { n: 3, timeline: four });
			// The open menu shows its rows with their rings.
			const menu = await state("The menu of v4 · latest", { n: 4, timeline: four }, 280);
			el<HTMLButtonElement>(menu.doc, "versions").click();
			await until(() => el<HTMLDivElement>(menu.doc, "versions-menu").hidden === false, 5000);
			await new Promise((r) => setTimeout(r, 300));
			await page.screenshot({
				element: box,
				path: `__screenshots__/host-versions-${server.config.browser.name}.png`,
			});
		} finally {
			box.remove();
			await page.viewport(414, 896);
		}
	});
});
