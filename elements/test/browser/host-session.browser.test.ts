import { page, server, userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, inject, it } from "vitest";
import { until } from "../helpers/page";

// The session chip of the public host page: the state of the link, the picker of the running
// sessions, Unlink, and the keys. The stand-in daemon serves the session route of each test under
// its own key. A POST links s1 live and s2 queued. s3 ended, so its POST answers 409.

const origin = inject("packServer");
const here = location.origin;
const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

interface Opened {
	win: Window;
	doc: Document;
	key: string;
}

interface Call {
	key: string;
	method: string;
	route: string;
	session: string | null;
}

/** Links a session of a key, as another tab of the host does. An empty session clears the link. */
async function link(key: string, session: string): Promise<void> {
	const res = await fetch(`${origin}/__session/${key}`, {
		method: "POST",
		body: JSON.stringify({ session }),
	});
	expect(res.status).toBe(200);
}

/**
 * Opens the host page with the session route of a new key, around a plain page. `linked` is the
 * session that the route links before the page opens. A key that starts with "e" lists no session,
 * and a key that starts with "b" starts with a broken link. With `box`, the frame shows its header
 * only and goes into the box with a label, for a picture.
 */
interface OpenOptions {
	session?: boolean;
	linked?: string;
	empty?: boolean;
	broken?: boolean;
	state?: string;
	box?: { root: HTMLElement; label: string; height: number };
}

async function open(o: OpenOptions = {}): Promise<Opened> {
	const pageId = `hs${Math.random().toString(36).slice(2, 8)}`;
	const res = await fetch(`${origin}/__pages/${pageId}`, {
		method: "POST",
		body: JSON.stringify({
			html: "<!doctype html><html><body><p>page</p></body></html>",
			files: {},
		}),
	});
	expect(res.status).toBe(200);
	const key = `${o.empty ? "e" : o.broken ? "b" : "k"}${Math.random().toString(36).slice(2, 8)}`;
	if (o.linked) await link(key, o.linked);
	const posted = await fetch(`${here}/__hosts`, {
		method: "POST",
		body: JSON.stringify({
			pack: origin,
			page: `${origin}/a/${pageId}/`,
			cap: pageId,
			title: "Pricing page",
			type: "app",
			frames: false,
			popups: false,
			...(o.state ? { state: o.state } : {}),
			...(o.session === false ? {} : { session: { url: `${origin}/__session/${key}` } }),
		}),
	});
	expect(posted.status).toBe(200);
	const frame = document.createElement("iframe");
	if (o.box) {
		frame.style.cssText = `width: 100%; height: ${o.box.height}px; border: 0`;
		const label = document.createElement("p");
		label.style.margin = "0";
		label.textContent = o.box.label;
		o.box.root.append(label);
	} else frame.style.cssText = "width: 900px; height: 600px; border: 0";
	frames.push(frame);
	const loaded = new Promise<void>((resolve) =>
		frame.addEventListener("load", () => resolve(), { once: true }),
	);
	frame.src = `${here}/h/${await posted.text()}/`;
	(o.box?.root ?? document.body).append(frame);
	await loaded;
	const doc = frame.contentDocument as Document;
	await until(() => !!doc.getElementById("page")?.getAttribute("src"), 10_000);
	return { win: frame.contentWindow as Window, doc, key };
}

/** The calls that the session route of a key got. */
async function calls(key: string): Promise<Call[]> {
	const all = (await (await fetch(`${origin}/__session/log`)).json()) as Call[];
	return all.filter((c) => c.key === key);
}

/** The POSTs that the session route of a key got. The test itself POSTs to set the link before a page opens. */
const posts = async (key: string): Promise<Call[]> =>
	(await calls(key)).filter((c) => c.method === "POST");

/** Polls an async check until it passes. `until` of the helpers takes a sync check. */
async function waitFor(check: () => Promise<boolean>, ms = 5000): Promise<void> {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await check()) return;
		await new Promise((r) => setTimeout(r, 20));
	}
	throw new Error("waitFor: timeout");
}

const chip = (doc: Document) => doc.getElementById("session") as HTMLButtonElement;
const pop = (doc: Document) => doc.getElementById("session-pop") as HTMLDivElement;
const rows = (doc: Document) => [...pop(doc).querySelectorAll<HTMLButtonElement>(".row")];
const unlink = (doc: Document) => pop(doc).querySelector<HTMLButtonElement>(".btn");
/** The words of the chip: the link and its session, then the state. */
const chipText = (doc: Document) =>
	[
		doc.getElementById("session-text")?.textContent,
		doc.getElementById("session-state")?.textContent,
	]
		.filter((part) => part)
		.join(" ");

/** The constructors of the window of the host page. */
const hostTypes = (win: Window) =>
	win as unknown as { Event: typeof Event; Response: typeof Response };

/** The SVG of the mark of the tab. */
const mark = (doc: Document) =>
	decodeURIComponent(
		(doc.getElementById("icon") as HTMLLinkElement).getAttribute("href") ?? "",
	).replace("data:image/svg+xml,", "");

/** Waits for the first read of the link: the chip shows then. */
async function shown(h: Opened): Promise<void> {
	await until(() => chip(h.doc).hidden === false, 5000);
}

/** Clicks the chip and waits for the list of the picker: session.ts is a lazy chunk, and the picker draws when its list arrives. */
async function openPicker(h: Opened): Promise<HTMLDivElement> {
	await shown(h);
	h.win.focus();
	chip(h.doc).click();
	await until(() => pop(h.doc).hidden === false, 5000);
	await waitFor(async () => (await calls(h.key)).some((c) => c.route === "sessions"));
	await until(
		() => rows(h.doc).length > 0 || pop(h.doc).textContent?.includes("No running") === true,
		5000,
	);
	return pop(h.doc);
}

describe("the session chip of the host page", () => {
	it("a page with no session route has no chip", async () => {
		const h = await open({ session: false });
		expect(chip(h.doc).hidden).toBe(true);
		expect(pop(h.doc).hidden).toBe(true);
	});

	it("the chip shows the state of the route", async () => {
		const h = await open({ linked: "s1" });
		await shown(h);
		expect(chipText(h.doc)).toBe("Linked · claude · “plan the header of the page” · live");
		// The symbol is for the eye only: the words carry the state.
		const sym = chip(h.doc).querySelector(".sym") as HTMLElement;
		expect(sym.textContent).toBe("●");
		expect(sym.getAttribute("aria-hidden")).toBe("true");
		expect(chip(h.doc).dataset.state).toBe("live");
		expect(chip(h.doc).getAttribute("aria-haspopup")).toBe("dialog");
		expect(chip(h.doc).getAttribute("aria-expanded")).toBe("false");
		expect(pop(h.doc).hidden).toBe(true);
		// The page read the link at load. More reads can come, for example when the tab shows again.
		const reads = (await calls(h.key)).filter((c) => c.route === "link" && c.method === "GET");
		expect(reads.length).toBeGreaterThanOrEqual(1);
		expect(reads.every((c) => c.session === null)).toBe(true);
	});

	it("an artifact with no link shows Not linked", async () => {
		const h = await open();
		await shown(h);
		expect(chipText(h.doc)).toBe("Not linked");
		expect((chip(h.doc).querySelector(".sym") as HTMLElement).textContent).toBe("○");
		expect(chip(h.doc).dataset.state).toBe("none");
	});

	it("the chip changes neither the title nor the mark of the tab", async () => {
		const saved = await open({ linked: "s1" });
		await shown(saved);
		expect(saved.doc.title).toBe("Pricing page");
		expect(mark(saved.doc)).toContain('stroke="#5AAEE8"');
		expect(mark(saved.doc)).not.toContain("#1FB386");
		const draft = await open({ linked: "s2", state: "live" });
		await shown(draft);
		expect(chipText(draft.doc)).toBe("Linked · opencode · “write the guide of the chart” · queued");
		expect(draft.doc.title).toBe("Live · Pricing page");
		expect(mark(draft.doc)).toContain('stroke="#1FB386"');
	});

	it("the chip reads the link again when the tab shows again, and each 20 seconds", async () => {
		const h = await open();
		await shown(h);
		expect(chipText(h.doc)).toBe("Not linked");
		const host = hostTypes(h.win);
		await link(h.key, "s1");
		h.doc.dispatchEvent(new host.Event("visibilitychange"));
		await until(() => chipText(h.doc).endsWith("· live"), 5000);
		await link(h.key, "s2");
		// No event this time: the chip reads the link on its own.
		await until(() => chipText(h.doc).endsWith("· queued"), 30_000);
		const reads = (await calls(h.key)).filter((c) => c.method === "GET" && c.route === "link");
		expect(reads.length).toBeGreaterThanOrEqual(3);
	}, 40_000);

	it("a read that fails keeps the chip and shows no banner", async () => {
		const h = await open({ linked: "s1" });
		await shown(h);
		const live = "Linked · claude · “plan the header of the page” · live";
		expect(chipText(h.doc)).toBe(live);
		// The next read of the link does not reach the route.
		const win = h.win as unknown as { fetch: typeof fetch };
		const real = win.fetch;
		const host = hostTypes(h.win);
		let refused = 0;
		win.fetch = (input, init) => {
			if (!String(input).endsWith(`/__session/${h.key}`)) return real.call(h.win, input, init);
			refused++;
			return Promise.resolve(new host.Response("{}", { status: 500 }));
		};
		h.doc.dispatchEvent(new host.Event("visibilitychange"));
		await until(() => refused >= 1, 5000);
		await new Promise((r) => setTimeout(r, 300));
		expect(chipText(h.doc)).toBe(live);
		expect(chip(h.doc).hidden).toBe(false);
		expect((h.doc.getElementById("banner") as HTMLElement).hidden).toBe(true);
	});
});

describe("the session picker of the host page", () => {
	it("a click on the chip lists the running sessions", async () => {
		const h = await open();
		const p = await openPicker(h);
		expect(chip(h.doc).getAttribute("aria-expanded")).toBe("true");
		expect(p.getAttribute("role")).toBe("dialog");
		expect(p.getAttribute("aria-label")).toBe("Linked session");
		expect(p.querySelector("h2")?.textContent).toBe("Linked session");
		expect(rows(h.doc).map((r) => r.dataset.session)).toEqual(["s1", "s2", "s3"]);
		const first = rows(h.doc)[0] as HTMLButtonElement;
		expect(first.querySelector(".label")?.textContent).toBe(
			"claude · “plan the header of the page”",
		);
		expect(first.querySelector("small")?.textContent).toBe(
			"/Users/me/Projects/acme · last turn 3 min ago",
		);
		// A session with no last turn shows its folder only.
		expect(rows(h.doc)[2]?.querySelector("small")?.textContent).toBe("/Users/me/Projects/acme-api");
		// The artifact has no link: no row is marked, and there is no Unlink.
		expect(p.querySelector("[aria-current]")).toBeNull();
		expect(unlink(h.doc)).toBeNull();
		// The focus goes to the first row.
		expect(h.doc.activeElement).toBe(first);
	});

	it("the picker shows No running sessions when the list is empty", async () => {
		const h = await open({ empty: true });
		const p = await openPicker(h);
		expect(p.textContent).toContain("No running sessions");
		expect(rows(h.doc)).toHaveLength(0);
		expect(h.doc.activeElement).toBe(p);
		await userEvent.keyboard("{Escape}");
		expect(p.hidden).toBe(true);
		expect(h.doc.activeElement).toBe(chip(h.doc));
	});

	it("Down and Enter pick a session, and the chip follows", async () => {
		const h = await open();
		await openPicker(h);
		expect(h.doc.activeElement).toBe(rows(h.doc)[0]);
		await userEvent.keyboard("{ArrowDown}");
		expect(h.doc.activeElement).toBe(rows(h.doc)[1]);
		const before = (await posts(h.key)).length;
		await userEvent.keyboard("{Enter}");
		await waitFor(async () => (await posts(h.key)).length > before);
		expect((await posts(h.key)).at(-1)).toEqual({
			key: h.key,
			method: "POST",
			route: "link",
			session: "s2",
		});
		await until(() => chipText(h.doc).endsWith("· queued"), 5000);
		expect(chipText(h.doc)).toBe("Linked · opencode · “write the guide of the chart” · queued");
		expect(chip(h.doc).dataset.state).toBe("queued");
		expect((chip(h.doc).querySelector(".sym") as HTMLElement).textContent).toBe("◐");
		// The picker stays open: the picked row has the check and the word Linked, and the reason
		// of the link shows. Unlink shows now.
		const p = pop(h.doc);
		expect(p.hidden).toBe(false);
		const picked = rows(h.doc)[1] as HTMLButtonElement;
		expect(picked.getAttribute("aria-current")).toBe("true");
		expect(picked.querySelector(".check")?.textContent).toBe("✓");
		expect(picked.querySelector(".tag")?.textContent).toBe("Linked");
		expect((rows(h.doc)[0] as HTMLElement).querySelector(".check")?.textContent).toBe("");
		expect(p.textContent).toContain("The agent works.");
		expect(unlink(h.doc)?.textContent).toBe("Unlink");
		expect(h.doc.activeElement).toBe(picked);
	});

	it("Unlink posts an empty session and clears the link", async () => {
		const h = await open({ linked: "s1" });
		await openPicker(h);
		// The focus starts on the linked row.
		expect(h.doc.activeElement).toBe(rows(h.doc)[0]);
		expect((rows(h.doc)[0] as HTMLElement).getAttribute("aria-current")).toBe("true");
		const button = unlink(h.doc) as HTMLButtonElement;
		expect(button.textContent).toBe("Unlink");
		const before = (await posts(h.key)).length;
		button.click();
		await waitFor(async () => (await posts(h.key)).length > before);
		expect((await posts(h.key)).at(-1)).toEqual({
			key: h.key,
			method: "POST",
			route: "link",
			session: "",
		});
		await until(() => chipText(h.doc) === "Not linked", 5000);
		expect(chip(h.doc).dataset.state).toBe("none");
		// No row is marked now, and Unlink is gone. The focus stays in the picker, on the first row.
		const p = pop(h.doc);
		expect(p.hidden).toBe(false);
		expect(p.querySelector("[aria-current]")).toBeNull();
		expect(unlink(h.doc)).toBeNull();
		expect(h.doc.activeElement).toBe(rows(h.doc)[0]);
	});

	it("Escape closes the picker and the focus goes back to the chip", async () => {
		const h = await open();
		const p = await openPicker(h);
		expect(p.hidden).toBe(false);
		await userEvent.keyboard("{Escape}");
		expect(p.hidden).toBe(true);
		expect(chip(h.doc).getAttribute("aria-expanded")).toBe("false");
		expect(h.doc.activeElement).toBe(chip(h.doc));
		expect(p.querySelector(".row")).toBeNull();
	});

	it("Tab stays inside the picker, and the arrows move between its rows", async () => {
		const h = await open({ linked: "s1" });
		await openPicker(h);
		// In the WebKit of the tests, Tab does not move the focus from a button to the next button.
		// So the test checks the two wraps only. Shift+Tab from the first row goes to Unlink, the
		// last control.
		await userEvent.tab({ shift: true });
		expect(h.doc.activeElement).toBe(unlink(h.doc));
		await userEvent.tab();
		expect(h.doc.activeElement).toBe(rows(h.doc)[0]);
		// Up from Unlink goes to the last row, and Down from the last row goes to the first.
		(unlink(h.doc) as HTMLButtonElement).focus();
		await userEvent.keyboard("{ArrowUp}");
		expect(h.doc.activeElement).toBe(rows(h.doc)[2]);
		await userEvent.keyboard("{ArrowDown}");
		expect(h.doc.activeElement).toBe(rows(h.doc)[0]);
		await userEvent.keyboard("{ArrowDown}");
		expect(h.doc.activeElement).toBe(rows(h.doc)[1]);
		expect(pop(h.doc).hidden).toBe(false);
	});

	it("a second click on the chip, and a click outside, close the picker", async () => {
		const h = await open();
		const p = await openPicker(h);
		// A click on the words of the chip: the target is a child of the button.
		(chip(h.doc).querySelector("#session-text") as HTMLElement).click();
		expect(p.hidden).toBe(true);
		await openPicker(h);
		const { Event } = hostTypes(h.win);
		const title = h.doc.getElementById("title") as HTMLElement;
		title.dispatchEvent(new Event("pointerdown", { bubbles: true }));
		expect(p.hidden).toBe(true);
		expect(chip(h.doc).getAttribute("aria-expanded")).toBe("false");
	});

	it("a 409 shows its message in the banner", async () => {
		const h = await open();
		await openPicker(h);
		// s3 ended between the list and the pick.
		(rows(h.doc)[2] as HTMLButtonElement).click();
		const banner = h.doc.getElementById("banner") as HTMLElement;
		await until(() => banner.hidden === false, 5000);
		expect(banner.textContent).toBe("The session ended. Link a running session.");
		// The link did not change.
		expect(chipText(h.doc)).toBe("Not linked");
		expect(pop(h.doc).hidden).toBe(false);
	});

	it("the chip in its four states, and the open picker", async () => {
		// The window of a test is 414 by 896 px. The picture needs more width, and a frame that holds
		// the open picker.
		await page.viewport(780, 760);
		const box = document.createElement("div");
		box.style.cssText =
			"display: grid; gap: 10px; width: 700px; padding: 12px; background: #f4f5f7";
		box.style.font = "13px system-ui";
		document.body.append(box);
		const header = (label: string, o: OpenOptions = {}, height = 44) =>
			open({ ...o, box: { root: box, label, height } });
		try {
			const live = await header("Live", { linked: "s1" });
			const queued = await header("Queued", { linked: "s2" });
			const broken = await header("Link broken", { broken: true });
			const none = await header("Not linked");
			const picker = await header("The picker", { linked: "s1" }, 340);
			await shown(picker);
			chip(picker.doc).click();
			await until(() => rows(picker.doc).length === 3, 5000);
			for (const h of [live, queued, broken, none, picker])
				await until(() => (h.doc.getElementById("progress") as HTMLElement).hidden, 10_000);
			await new Promise((r) => setTimeout(r, 300));
			await page.screenshot({
				element: box,
				path: `__screenshots__/host-session-${server.config.browser.name}.png`,
			});
			// A broken link keeps the name of its session.
			expect(chipText(broken.doc)).toBe("Link broken · claude · “refactor the store”");
			expect((chip(broken.doc).querySelector(".sym") as HTMLElement).textContent).toBe("✕");
		} finally {
			box.remove();
			await page.viewport(414, 896);
		}
	});
});
