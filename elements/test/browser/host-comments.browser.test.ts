import { page, server, userEvent } from "@vitest/browser/context";
import { afterEach, describe, expect, inject, it } from "vitest";
import canvasHtml from "../../src/canvas/canvas.html?raw";
import docHtml from "../../src/doc/doc.html?raw";
import { eventsOf, openHost, stream, writePage } from "../helpers/live";
import { until, wait } from "../helpers/page";
import { pushTimeline } from "../helpers/reload";

// Comment mode of the public host page: the Comment button, the C key, the tray with its tabs and
// its actions, the stream of the comments route, and the start on a page that follows the newest
// state. The stand-in daemon serves the comments route of each test under its own key. The
// artifact page posts each event of the host to top, and answers the commands of the test.

const origin = inject("packServer");
const here = location.origin;
const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

/** The script of an artifact page of the test: it posts each event of the host to top, posts a pick (with the data of the command, else the anchor), and presses a key. */
const PROBE = `<script>
addEventListener("message", (ev) => {
	const d = ev.data;
	if (d?.v === "trebi-artifact/1" && d.type === "event") top.postMessage({ host: d.name, data: d.data }, "*");
	if (d?.cmd === "pick") parent.postMessage({ v: "trebi-artifact/1", type: "event", name: "comment.pick", data: d.data ?? { anchor: d.anchor } }, "*");
	if (d?.cmd === "key") {
		const el = d.vp ? document.querySelector("#canvas").shadowRoot.querySelector(".vp") : document.body;
		el.dispatchEvent(new KeyboardEvent("keydown", { key: d.key, bubbles: true, cancelable: true, composed: true }));
	}
});
</script>`;

/** A plain page with the picker script, a button to comment, and the probe. */
const plainPage = `<!doctype html><html><head><script type="module" src="/_t/elements@1/live.js"></script>${PROBE}</head><body style="font: 15px system-ui; padding: 24px"><h1 data-oid="title">Onboarding flow</h1><p>Revenue grows 12% in Q4.</p><button data-oid="cta-start" style="padding: 8px 16px">Get started</button></body></html>`;
/** A doc and a canvas, each with the probe before the end of the body. */
const docPage = {
	html: docHtml.replace("</body>", `${PROBE}</body>`),
	files: { "doc.md": "# Plan\n\nRenewals carry the growth.\n" },
};
const canvasPage = {
	html: canvasHtml.replace("</body>", `${PROBE}</body>`),
	files: {
		"canvas.json": JSON.stringify({
			v: 3,
			boards: {
				"a.html": { x: 0, y: 0, w: 200, h: 100 },
				"b.html": { x: 300, y: 0, w: 200, h: 100 },
			},
			order: ["a.html", "b.html"],
		}),
		"a.html": "<!doctype html><body>a</body>",
		"b.html": "<!doctype html><body>b</body>",
	},
};

interface Opened {
	win: Window;
	doc: Document;
	frame: HTMLIFrameElement;
	page: () => HTMLIFrameElement;
	reload: string;
}

/** Opens the host page of a config around a page of the artifact. */
async function open(
	p: { html: string; files?: Record<string, string> },
	config: Record<string, unknown>,
	search = "",
): Promise<Opened> {
	const pageId = `hc${Math.random().toString(36).slice(2, 8)}`;
	await writePage(pageId, { "index.html": p.html, ...(p.files ?? {}) });
	const id = `r${Math.random().toString(36).slice(2, 8)}`;
	const h = await openHost(pageId, stream(id), { config, search });
	frames.push(h.frame);
	return { ...h, reload: id };
}

/** A comments route of a test on a new key, its crop route, and the key. */
function comments(): { key: string; comments: { url: string; version: number; crop: string } } {
	const key = `k${Math.random().toString(36).slice(2, 8)}`;
	const url = `${origin}/__comments/${key}`;
	return { key, comments: { url, version: 3, crop: `${url}/{comment}/crop.png` } };
}

/** Sets the list of the route of a key, and its batches with open comments. */
async function seed(key: string, list: unknown[], batches?: unknown[]): Promise<void> {
	const res = await fetch(`${origin}/__comments/${key}/seed`, {
		method: "POST",
		body: JSON.stringify({ comments: list, batches }),
	});
	expect(res.status).toBe(200);
}

/** The POSTs that the route of a key got, in order. */
async function calls(key: string): Promise<{ method: string; route: string; body: unknown }[]> {
	const all = (await (await fetch(`${origin}/__comment/log?key=${key}`)).json()) as {
		key: string;
		method: string;
		route: string;
		body: unknown;
	}[];
	return all
		.filter((c) => c.method === "POST")
		.map(({ method, route, body }) => ({ method, route, body }));
}

/** Sends a frame of the stream to the open trays of a key. */
async function streamFrame(key: string): Promise<void> {
	const res = await fetch(`${origin}/__comments/${key}/stream`, { method: "POST", body: "{}" });
	expect(res.status).toBe(200);
}

/** The list of the route of a key. */
async function listOf(key: string): Promise<{ id: string }[]> {
	const body = (await (await fetch(`${origin}/__comments/${key}`)).json()) as {
		comments: { id: string }[];
	};
	return body.comments;
}

const at = "2026-12-21T10:00:00Z";
const cta = { oid: "cta-start", tag: "button", text: "Get started" };
/** A comment of the list of a test. */
const comment = (id: string, extra: Record<string, unknown>): Record<string, unknown> => ({
	id,
	artifact_id: "art_1",
	version: 3,
	anchor: { element: cta },
	text: "This button is too close to the form.",
	author_kind: "user",
	author: "you",
	state: "pending",
	revision: 1,
	created_at: at,
	updated_at: at,
	...extra,
});
/** A pending thread, an addressed thread with the answer of an agent, and an open thread on a quote. */
const list = [
	comment("c12", {}),
	comment("c13", {
		state: "addressed",
		addressed: 4,
		batch: "b1",
		anchor: { element: { oid: "title", tag: "h1", text: "Onboarding flow" } },
		text: "Use the product name, not Acme.",
	}),
	comment("c14", {
		parent_id: "c13",
		author_kind: "agent",
		author: "assistant",
		state: "open",
		text: "The source is in version 4.",
	}),
	comment("c15", {
		state: "open",
		anchor: { quote: "grows 12%" },
		text: "Which quarter is the base?",
	}),
];

const btn = (h: Opened) => h.doc.getElementById("comment") as HTMLButtonElement;
const tray = (h: Opened) => h.doc.getElementById("tray") as HTMLElement;
const pressed = (h: Opened) => btn(h).getAttribute("aria-pressed");
const pageWin = (h: Opened) => h.page().contentWindow as Window;
const tabLabels = (h: Opened) =>
	[...tray(h).querySelectorAll(".tabs .button")].map((b) => b.textContent);
/** The id and the tag of each card of the tab that shows. */
const cards = (h: Opened) =>
	[...tray(h).querySelectorAll<HTMLElement>(".thread:not(.composer)")].map((c) => [
		c.dataset.key,
		c.querySelector(".state")?.textContent,
	]);
const tab = (h: Opened, name: string) =>
	tray(h).querySelector<HTMLButtonElement>(`[data-tab="${name}"]`);
const action = (h: Opened, name: string, id?: string) =>
	tray(h).querySelector<HTMLButtonElement>(`[data-act="${name}"]${id ? `[data-id="${id}"]` : ""}`);
const field = (h: Opened, key: string) =>
	tray(h).querySelector<HTMLTextAreaElement>(`[data-key="${key}"]`);
const emptyText = (h: Opened) => tray(h).querySelector(".empty")?.textContent;
/** The lines of the batches of the tray: the key, the name, the mark of the symbol (the symbol is for the eye only), and the words of the delivery with the symbol. */
const lines = (h: Opened) =>
	[...tray(h).querySelectorAll<HTMLElement>(".batch")].map((b) => [
		b.dataset.key,
		b.querySelector(".where")?.textContent,
		b.querySelector(".sym")?.getAttribute("aria-hidden"),
		b.querySelector(".delivery")?.textContent,
	]);

/** Types a text in a field of the tray. */
function type(h: Opened, key: string, text: string): void {
	const f = field(h, key) as HTMLTextAreaElement;
	f.value = text;
	f.dispatchEvent(new Event("input"));
}

/** Waits until the frame of the page drew and the host page is out of its loading state. */
async function settled(h: Opened): Promise<void> {
	await until(() => h.doc.getElementById("shell")?.getAttribute("aria-busy") === "false", 10_000);
	await wait(100);
}

/** Starts comment mode with the button, and waits until the tray shows a state. */
async function modeOn(h: Opened, shown: () => boolean): Promise<void> {
	btn(h).click();
	await until(() => pressed(h) === "true" && shown(), 10_000);
}

const picked = {
	element: { oid: "cta-start", tag: "button", text: "Get started", path: "button" },
};

describe("comment mode of the host page", () => {
	it("the Comment button shows with a comments route, the frame URL has the comment flag, C starts comment mode, and Escape ends it", async () => {
		const { comments: route } = comments();
		const h = await open({ html: plainPage }, { comments: route });
		expect(btn(h).hidden).toBe(false);
		expect(btn(h).title).toBe("Comment (C)");
		expect(h.page().getAttribute("src")).toContain("comment=1");
		expect(pressed(h)).toBe("false");
		await settled(h);
		const got = await eventsOf(async () => {
			h.win.focus();
			await userEvent.keyboard("c");
			await until(() => pressed(h) === "true");
			expect(tray(h).hidden).toBe(false);
			await wait(150);
		});
		expect(got.filter((g) => g.host === "comment.mode")).toEqual([
			{ host: "comment.mode", data: { on: true } },
		]);
		await userEvent.keyboard("{Escape}");
		expect(pressed(h)).toBe("false");
		expect(tray(h).hidden).toBe(true);
		// With no comments route, the page has no button.
		const none = await open({ html: plainPage }, {});
		expect(btn(none).hidden).toBe(true);
	});

	it("C inside a doc frame and inside a canvas frame reaches the host, and Escape there ends the mode", async () => {
		const { comments: route } = comments();
		for (const [type, p, vp] of [
			["doc", docPage, false],
			["canvas", canvasPage, true],
		] as const) {
			const h = await open(p, { comments: route, type });
			await settled(h);
			pageWin(h).postMessage({ cmd: "key", key: "c", vp }, "*");
			await until(() => pressed(h) === "true", 10_000);
			await wait(150);
			pageWin(h).postMessage({ cmd: "key", key: "Escape", vp }, "*");
			await until(() => pressed(h) === "false", 10_000);
			expect(tray(h).hidden).toBe(true);
		}
	});

	it("a pick opens the composer with the focus, Save posts the comment to the route, and the frame gets its pin", async () => {
		const { key, comments: route } = comments();
		const h = await open({ html: plainPage }, { comments: route });
		await modeOn(h, () => emptyText(h) === "No pending comments");
		pageWin(h).postMessage({ cmd: "pick", anchor: picked }, "*");
		await until(() => field(h, "composer") !== null);
		expect(h.doc.activeElement).toBe(field(h, "composer"));
		expect(tray(h).querySelector(".composer .head")?.textContent).toBe(
			"Element · button “Get started”",
		);
		expect(action(h, "save")?.disabled).toBe(true);
		const got = await eventsOf(async () => {
			type(h, "composer", "Too close to the form.");
			expect(action(h, "save")?.disabled).toBe(false);
			action(h, "save")?.click();
			await until(() => cards(h).length === 1);
		});
		expect((await calls(key)).slice(-1)).toEqual([
			{
				method: "POST",
				route: "",
				body: { version: 3, anchor: picked, text: "Too close to the form." },
			},
		]);
		expect(cards(h)).toEqual([[`thread:${(await listOf(key))[0]?.id}`, "pending"]]);
		expect(field(h, "composer")).toBeNull();
		expect(got.filter((g) => g.host === "comment.pins").at(-1)?.data).toEqual({
			pins: [{ id: (await listOf(key))[0]?.id, n: 3, num: 1, state: "pending", anchor: picked }],
		});
	});

	it("the tabs show the counts. Reply answers a thread, Resolve resolves it, Edit and Delete change a pending comment, and Submit sends the pending comments", async () => {
		const { key, comments: route } = comments();
		await seed(key, list);
		const h = await open({ html: plainPage }, { comments: route });
		await modeOn(h, () => tabLabels(h).join() === "Pending 1,Open 2,Resolved");
		expect(cards(h)).toEqual([["thread:c12", "pending"]]);
		expect(tray(h).querySelector('[data-key="thread:c12"] .where')?.textContent).toBe(
			"Element · button “Get started”",
		);
		// The Open tab: the addressed thread with the answer of the agent, and the open thread.
		tab(h, "open")?.click();
		await until(() => cards(h).length === 2);
		// The page shows v3, older than v4 that addressed the thread: the tag says where to go.
		expect(cards(h)).toEqual([
			["thread:c13", "Addressed in v4 · Go to v4"],
			["thread:c15", "open"],
		]);
		expect(tray(h).querySelector('[data-key="thread:c13"] .num')?.textContent).toBe("✓");
		expect(tray(h).querySelector('[data-key="thread:c13"] .who')?.textContent).toBe("agent · v4");
		expect(tray(h).querySelector('[data-key="thread:c13"] .reply .text')?.textContent).toBe(
			"The source is in version 4.",
		);
		expect(tray(h).querySelector('[data-key="thread:c15"] .where')?.textContent).toBe(
			"Text · “grows 12%”",
		);
		// Resolve.
		action(h, "resolve", "c15")?.click();
		await until(() => tabLabels(h).join() === "Pending 1,Open 1,Resolved 1");
		expect((await calls(key)).at(-1)).toEqual({
			method: "POST",
			route: "/c15/resolve",
			body: undefined,
		});
		// Reply: the composer names the thread, and the reply goes under it.
		action(h, "reply", "c13")?.click();
		await until(() => field(h, "composer") !== null);
		expect(tray(h).querySelector(".composer .head")?.textContent).toBe("Reply to comment 2");
		type(h, "composer", "Thanks.");
		action(h, "save")?.click();
		await until(() => tray(h).querySelectorAll('[data-key="thread:c13"] .reply').length === 2);
		expect((await calls(key)).at(-1)?.body).toEqual({
			version: 3,
			anchor: { element: { oid: "title", tag: "h1", text: "Onboarding flow" } },
			text: "Thanks.",
			parent_id: "c13",
		});
		// Edit and Delete on the pending comment.
		tab(h, "pending")?.click();
		await until(() => cards(h).length === 1 && cards(h)[0]?.[0] === "thread:c12");
		action(h, "edit", "c12")?.click();
		await until(() => field(h, "composer")?.value === "This button is too close to the form.");
		type(h, "composer", "Move it down.");
		action(h, "save")?.click();
		await until(
			() => tray(h).querySelector('[data-key="thread:c12"] .text')?.textContent === "Move it down.",
		);
		expect((await calls(key)).at(-1)).toEqual({
			method: "POST",
			route: "/c12/edit",
			body: { text: "Move it down." },
		});
		action(h, "delete", "c12")?.click();
		await until(() => emptyText(h) === "No pending comments");
		expect((await calls(key)).at(-1)).toEqual({
			method: "POST",
			route: "/c12/delete",
			body: undefined,
		});
		// A new comment, then Submit with a note.
		pageWin(h).postMessage({ cmd: "pick", anchor: picked }, "*");
		await until(() => field(h, "composer") !== null);
		type(h, "composer", "One more.");
		action(h, "save")?.click();
		// The reply waits for its submit too: two comments are pending.
		await until(() => action(h, "submit")?.textContent === "Submit 2 comments");
		type(h, "note", "For the next pass.");
		action(h, "submit")?.click();
		await until(() => emptyText(h) === "No pending comments");
		expect((await calls(key)).at(-1)).toEqual({
			method: "POST",
			route: "/submit",
			body: { version: 3, note: "For the next pass." },
		});
		expect(tabLabels(h).join()).toBe("Pending,Open 2,Resolved 1");
	});

	it("a thread whose anchor is missing in this version says so, shows the crop of its origin, and a click opens that version at the thread", async () => {
		const { key, comments: route } = comments();
		await seed(key, [
			comment("c16", {
				version: 2,
				state: "open",
				anchor: { element: { oid: "gone", tag: "button", text: "Buy now" } },
				text: "The old button.",
				crop: { state: "ready", w: 128, h: 128 },
				match: { version: 3, status: "missing", check: "source" },
			}),
			comment("c17", {
				version: 2,
				state: "open",
				match: { version: 3, status: "missing", check: "source" },
				crop: { state: "none", reason: "A canvas position has no crop." },
			}),
		]);
		const versions = [{ n: 3, at, by: "you" }];
		const h = await open(
			{ html: plainPage },
			{
				comments: route,
				timeline: { versions, changed: 0 },
				version_url: "/v/{n}",
				latest_url: "/latest",
			},
		);
		await modeOn(h, () => tabLabels(h).join() === "Pending,Open 2,Resolved");
		tab(h, "open")?.click();
		await until(() => cards(h).length === 2);
		const card = (id: string) => tray(h).querySelector(`[data-key="thread:${id}"]`) as HTMLElement;
		expect(cards(h)).toEqual([
			["thread:c16", "open"],
			["thread:c17", "open"],
		]);
		const words = (id: string) =>
			[...card(id).querySelectorAll(".origin, .anchor .mark, .anchor .words")].map(
				(e) => e.textContent,
			);
		expect(words("c16")).toEqual(["from v2", "⊘", "Not in v3"]);
		expect(words("c17")).toEqual(["from v2", "⊘", "Not in v3"]);
		const img = card("c16").querySelector<HTMLImageElement>(".crop img") as HTMLImageElement;
		expect([img.alt, img.closest("button")?.getAttribute("aria-label")]).toEqual([
			"Crop of comment 1 in v2",
			"Crop of comment 1 in v2, at full size",
		]);
		expect(card("c17").querySelector(".cropnote")?.textContent).toBe("No crop of v2");
		// The place of the thread is a button that opens v2 at the thread. The query keeps the thread.
		const show = card("c16").querySelector<HTMLButtonElement>(
			"[data-act='show']",
		) as HTMLButtonElement;
		expect(show.getAttribute("aria-label")).toBe("Open v2 at comment 1");
		const loaded = new Promise<void>((r) =>
			h.frame.addEventListener("load", () => r(), { once: true }),
		);
		show.click();
		await loaded;
		expect(h.win.location.pathname + h.win.location.search).toBe("/v/2?thread=c16&comment=1");
	});

	it("a load with ?thread= opens the tray on the thread, scrolls the frame to its pin, and drops the query", async () => {
		const { key, comments: route } = comments();
		await seed(key, [
			comment("c15", { state: "open", anchor: { quote: "grows 12%" } }),
			comment("c12", {}),
		]);
		const versions = [{ n: 3, at, by: "you" }];
		const got = await eventsOf(async () => {
			const h = await open(
				{ html: plainPage },
				{
					comments: route,
					timeline: { versions, changed: 0 },
					version_url: "/v/{n}",
					latest_url: "/latest",
				},
				"?thread=c15",
			);
			await until(
				() => tray(h).querySelector('[data-key="thread:c15"]')?.classList.contains("focus"),
				10_000,
			);
			// The frame scrolls to its pin after the tray drew.
			await wait(500);
			expect(pressed(h)).toBe("true");
			// The thread is open: its tab is Open.
			expect(tab(h, "open")?.getAttribute("aria-selected")).toBe("true");
			expect(h.win.location.search).toBe("");
			expect(tray(h).querySelector("[data-key='thread:c12']")).toBeNull();
		});
		expect(got.filter((g) => g.host === "comment.focus").at(-1)?.data).toEqual({ comment: "c15" });
	});

	it("a changed thread has a mark and Show v<n>, which opens the crop of its origin and a link to that version", async () => {
		const { key, comments: route } = comments();
		await seed(key, [
			comment("c18", {
				version: 2,
				state: "open",
				text: "The button says Get started.",
				crop: { state: "ready", w: 128, h: 128 },
				match: { version: 3, status: "changed", changes: ["text"], check: "source" },
			}),
		]);
		const versions = [{ n: 3, at, by: "you" }];
		const h = await open(
			{ html: plainPage },
			{
				comments: route,
				timeline: { versions, changed: 0 },
				version_url: "/v/{n}",
				latest_url: "/latest",
			},
		);
		await modeOn(h, () => tabLabels(h).join() === "Pending,Open 1,Resolved");
		tab(h, "open")?.click();
		await until(() => cards(h).length === 1);
		const card = tray(h).querySelector("[data-key='thread:c18']") as HTMLElement;
		expect(
			[...card.querySelectorAll(".origin, .anchor .mark, .anchor .words, [data-act='origin']")].map(
				(e) => e.textContent,
			),
		).toEqual(["from v2", "▲", "Changed since v2", "Show v2"]);
		const loaded = new Promise<void>((r) =>
			h.frame.addEventListener("load", () => r(), { once: true }),
		);
		const popover = () => tray(h).querySelector("[data-key='thread:c18'] .popover");
		action(h, "origin", "c18")?.click();
		await until(() => popover()?.querySelector("img") !== null);
		expect(popover()?.querySelector("img")?.getAttribute("alt")).toBe("Crop of comment 1 in v2");
		h.win.focus();
		await userEvent.keyboard("{Escape}");
		await until(() => popover() === null);
		expect(pressed(h)).toBe("true");
		action(h, "origin", "c18")?.click();
		await until(() => popover()?.querySelector("[data-act='open']") !== null);
		popover()?.querySelector<HTMLButtonElement>("[data-act='open']")?.click();
		await loaded;
		expect(h.win.location.pathname + h.win.location.search).toBe("/v/2?thread=c18&comment=1");
	});

	it("the page measures the anchors of its pins: the host posts the reports to the anchored route and reads the list again, and posts nothing on a state in progress", async () => {
		const rows: [string, Record<string, number>, number][] = [
			["a saved version", { version: 3 }, 1],
			["a state in progress", { version: 0 }, 0],
		];
		for (const [name, version, posts] of rows) {
			const { key } = comments();
			await seed(key, [
				comment("c12", { match: { version: version.version, status: "pending", check: "source" } }),
			]);
			const h = await open(
				{ html: plainPage },
				{ comments: { url: `${origin}/__comments/${key}`, ...version } },
			);
			await modeOn(h, () => cards(h).length === 1);
			await until(
				async () => (await calls(key)).filter((c) => c.route === "/anchored").length >= posts,
				5000,
			);
			const sent = (await calls(key)).filter((c) => c.route === "/anchored");
			expect(sent.length, name).toBe(posts);
			if (posts === 0) continue;
			// The page found the button by its data-oid: the row becomes a layout.
			const body = sent[0]?.body as {
				version: number;
				reports: { comment_id: string; status: string; anchor: { element: { path: string } } }[];
			};
			expect(body.version).toBe(3);
			expect(body.reports.map((r) => [r.comment_id, r.status, r.anchor.element.path])).toEqual([
				["c12", "same", "button"],
			]);
		}
	});

	it("a frame of the stream reads the list again: a thread that another tab added shows with no reload", async () => {
		const { key, comments: route } = comments();
		const h = await open({ html: plainPage }, { comments: route });
		await modeOn(h, () => emptyText(h) === "No pending comments");
		await seed(key, [comment("c12", {})]);
		const got = await eventsOf(async () => {
			await streamFrame(key);
			await until(() => cards(h).length === 1);
		});
		expect(got.some((g) => g.host === "comments.changed")).toBe(true);
		expect(got.filter((g) => g.host === "comment.pins").at(-1)?.data).toEqual({
			pins: [{ id: "c12", n: 3, num: 1, state: "pending", anchor: { element: cta } }],
		});
	});

	it("on a page that follows the newest state, comment mode goes to the page of a version with comment=1, after a snapshot when the state is in progress. A fixed page starts the mode at once", async () => {
		const { comments: route } = comments();
		const versions = [
			{ n: 5, at, by: "browser", label: "snapshot" },
			{ n: 4, at: "2026-12-21T09:00:00Z", by: "you" },
		];
		const routes = { version_url: "/v/{n}", latest_url: "/latest", snapshot: `${here}/__snapshot` };
		const log = async () => (await (await fetch(`${here}/__snapshot/log`)).json()) as string[];
		const cases: [string, Record<string, unknown>, number][] = [
			["in progress", { state: "live", timeline: { versions, changed: 2 }, follow: true }, 1],
			["not in progress", { state: "saved", timeline: { versions, changed: 0 }, follow: true }, 0],
			[
				"a snapshot that fails",
				{
					state: "live",
					timeline: { versions, changed: 2 },
					follow: true,
					snapshot: `${here}/__snapshot/fail`,
				},
				1,
			],
		];
		for (const [name, config, snapshots] of cases) {
			const h = await open({ html: plainPage }, { comments: route, ...routes, ...config });
			const before = (await log()).length;
			const loaded = new Promise<void>((r) =>
				h.frame.addEventListener("load", () => r(), { once: true }),
			);
			btn(h).click();
			await loaded;
			expect(h.win.location.pathname + h.win.location.search, name).toBe("/v/5?comment=1");
			expect((await log()).length - before, name).toBe(snapshots);
		}
		const fixed = await open(
			{ html: plainPage },
			{ comments: route, ...routes, timeline: { versions, changed: 2 } },
		);
		await modeOn(fixed, () => !fixed.doc.getElementById("tray")?.hidden);
		expect(fixed.win.location.pathname).toMatch(/^\/h\//);
	});

	it("a page at ?comment=1 starts in comment mode, the flag goes out of the address, and a timeline event changes nothing", async () => {
		const { key, comments: route } = comments();
		await seed(key, [comment("c12", {})]);
		const versions = [{ n: 5, at, by: "you" }];
		const got = await eventsOf(async () => {
			const h = await open(
				{ html: plainPage },
				{
					comments: route,
					n: 5,
					timeline: { versions, changed: 2 },
					version_url: "/v/{n}",
					latest_url: "/latest",
				},
				"?comment=1",
			);
			await until(() => cards(h).length === 1, 10_000);
			expect(pressed(h)).toBe("true");
			expect(h.win.location.search).toBe("");
			await pushTimeline(h.reload, { versions, changed: 3 });
			await until(
				() => h.doc.getElementById("since-text")?.textContent === "3 changes since v5",
				10_000,
			);
			expect(pressed(h)).toBe("true");
			expect(h.doc.getElementById("tray")?.hidden).toBe(false);
		});
		expect(got.filter((g) => g.host === "comment.mode")).toEqual([
			{ host: "comment.mode", data: { on: true } },
		]);
	});

	it("Escape closes the composer first, the arrows move between the tabs, and C in a field of the tray does nothing", async () => {
		const { comments: route } = comments();
		const h = await open({ html: plainPage }, { comments: route });
		await modeOn(h, () => !tray(h).hidden);
		pageWin(h).postMessage({ cmd: "pick", anchor: picked }, "*");
		await until(() => field(h, "composer") !== null);
		h.win.focus();
		await userEvent.keyboard("c");
		expect(pressed(h)).toBe("true");
		expect(field(h, "composer")).not.toBeNull();
		await userEvent.keyboard("{Escape}");
		await until(() => field(h, "composer") === null);
		expect(pressed(h)).toBe("true");
		await userEvent.keyboard("{Escape}");
		expect(pressed(h)).toBe("false");
		// The tabs: the arrows select the next tab and keep the focus on the tabs.
		await modeOn(h, () => tab(h, "pending") !== null);
		tab(h, "pending")?.focus();
		await userEvent.keyboard("{ArrowRight}");
		await until(() => tab(h, "open")?.getAttribute("aria-selected") === "true");
		expect(h.doc.activeElement).toBe(tab(h, "open"));
		await userEvent.keyboard("{ArrowLeft}");
		await until(() => tab(h, "pending")?.getAttribute("aria-selected") === "true");
	});

	it("the crop of a comment: ready shows the thumbnail with the address of the crop, queued and none show their text, and a click opens the crop at full size", async () => {
		const { key, comments: route } = comments();
		await seed(key, [
			comment("c21", {
				anchor: {
					point: {
						path: "img/hero.png",
						natural: { w: 1200, h: 800 },
						x: 412,
						y: 96,
						fx: 0.34,
						fy: 0.12,
					},
				},
				crop: { state: "ready", w: 128, h: 128 },
			}),
			comment("c22", {
				anchor: { region: { x: 18, y: 332, w: 524, h: 54 } },
				crop: { state: "queued" },
			}),
			comment("c23", {
				anchor: { canvas: { x: 1840, y: 220 }, near: "welcome.html" },
				crop: { state: "none", reason: "A canvas position has no crop." },
			}),
		]);
		const h = await open({ html: plainPage }, { comments: route });
		await modeOn(h, () => tabLabels(h).join() === "Pending 3,Open,Resolved");
		const thumb = (id: string) =>
			tray(h).querySelector<HTMLButtonElement>(`[data-act="crop"][data-id="${id}"]`);
		const img = thumb("c21")?.querySelector("img") as HTMLImageElement;
		expect(img.src).toBe(`${origin}/__comments/${key}/c21/crop.png`);
		expect(img.alt).toBe("Crop of comment 1");
		expect(thumb("c21")?.getAttribute("aria-label")).toBe("Crop of comment 1, at full size");
		expect(thumb("c22")).toBeNull();
		expect(thumb("c23")).toBeNull();
		// The policy of the host page lets the thumbnail load from the folder of the crops.
		await until(() => img.naturalWidth === 128, 10_000);
		const note = (id: string) =>
			tray(h).querySelector(`[data-key="thread:${id}"] .cropnote`)?.textContent;
		expect(note("c22")).toBe("Crop in the queue");
		expect(note("c23")).toBe("No crop: A canvas position has no crop.");
		// A click opens the crop at full size in the dialog of the host. Escape closes the dialog,
		// and comment mode stays.
		thumb("c21")?.click();
		const dialog = h.doc.getElementById("crop-view") as HTMLDialogElement;
		await until(() => dialog.open);
		expect(h.doc.getElementById("crop-view-img")?.getAttribute("src")).toBe(img.src);
		h.win.focus();
		await userEvent.keyboard("{Escape}");
		await until(() => !dialog.open);
		expect(pressed(h)).toBe("true");
	});

	it("the Open tab shows one line for each batch with open comments: its name, the count of its comments, and the symbol and the words of its delivery. The other tabs show no line", async () => {
		const { key, comments: route } = comments();
		const inBatch = (id: string, b: string) => comment(id, { state: "open", batch: b });
		const sent = { artifact_id: "art_1", version: 3, note: "", author: "you", created_at: at };
		await seed(
			key,
			[inBatch("c13", "b6"), inBatch("c15", "b7"), inBatch("c16", "b7"), inBatch("c17", "b8")],
			[
				{
					...sent,
					id: "b6",
					comments: ["c13"],
					delivery: { state: "delivered", label: "Sent to the session", at },
				},
				{
					...sent,
					id: "b7",
					comments: ["c15", "c16"],
					delivery: { state: "queued", label: "Waiting: no linked session" },
				},
				{ ...sent, id: "b8", comments: ["c17"] },
			],
		);
		await page.viewport(1200, 760);
		try {
			const h = await open({ html: plainPage }, { comments: route, title: "Onboarding flow" });
			await modeOn(h, () => tabLabels(h).join() === "Pending,Open 4,Resolved");
			expect(lines(h)).toEqual([]);
			tab(h, "open")?.click();
			await until(() => lines(h).length === 3);
			expect(lines(h)).toEqual([
				["batch:b6", "Batch b6 · 1 comment", "true", "✓ Sent to the session"],
				["batch:b7", "Batch b7 · 2 comments", "true", "◷ Waiting: no linked session"],
				["batch:b8", "Batch b8 · 1 comment", undefined, undefined],
			]);
			// The cards of the threads come after the lines.
			expect(cards(h).map(([id]) => id)).toEqual([
				"thread:c13",
				"thread:c15",
				"thread:c16",
				"thread:c17",
			]);
			await wait(600);
			await page.screenshot({
				element: h.frame,
				path: `__screenshots__/host-comments-batches-${server.config.browser.name}.png`,
			});
			tab(h, "pending")?.click();
			await until(() => lines(h).length === 0);
		} finally {
			await page.viewport(414, 896);
		}
	});

	it("in Play the arrows move between the boards: after a click on Play, after Save, and after Cancel. In the composer they stay in the text", async () => {
		const { comments: route } = comments();
		const ready = {
			v: "trebi-artifact/1",
			type: "ready",
			artifact: { id: "art_1", version: 3, title: "Test", type: "canvas" },
			capabilities: [],
			viewer: { kind: "owner", id: "owner" },
		};
		const h = await open(canvasPage, { comments: route, type: "canvas", ready });
		await settled(h);
		const shown = () => new URL(h.win.location.href).searchParams.get("board");
		const arrow = async (key: string, board: string) => {
			await userEvent.keyboard(`{${key}}`);
			await until(() => shown() === board);
		};
		const play = h.doc.getElementById("play") as HTMLButtonElement;
		await until(() => !play.disabled);
		h.win.focus();
		play.click();
		await until(() => shown() === "a.html");
		await arrow("ArrowRight", "b.html");
		await arrow("ArrowLeft", "a.html");
		await modeOn(h, () => emptyText(h) === "No pending comments");
		for (const [end, key, board] of [
			["save", "ArrowRight", "b.html"],
			["cancel", "ArrowLeft", "a.html"],
		] as const) {
			const before = shown();
			pageWin(h).postMessage({ cmd: "pick", anchor: { board: before } }, "*");
			await until(() => field(h, "composer") !== null);
			type(h, "composer", "Too wide.");
			await userEvent.keyboard(`{${key}}`);
			await wait(150);
			expect(shown()).toBe(before);
			action(h, end)?.click();
			await until(() => field(h, "composer") === null);
			await arrow(key, board);
		}
	});

	it("the box of a reply is in the card of its thread, Ctrl+Enter saves it, and the reply of an agent has its own look", async () => {
		const { key, comments: route } = comments();
		await seed(key, list);
		const h = await open({ html: plainPage }, { comments: route });
		await modeOn(h, () => cards(h).length === 1);
		tab(h, "open")?.click();
		await until(() => cards(h).length === 2);
		action(h, "reply", "c13")?.click();
		await until(() => field(h, "composer") !== null);
		const box = field(h, "composer") as HTMLTextAreaElement;
		expect(box.closest('[data-key="thread:c13"]')).not.toBeNull();
		expect(h.doc.activeElement).toBe(box);
		// An empty text saves nothing.
		await userEvent.keyboard("{Control>}{Enter}{/Control}");
		expect(field(h, "composer")).toBe(box);
		await userEvent.keyboard("Thanks.{Control>}{Enter}{/Control}");
		await until(() => tray(h).querySelectorAll('[data-key="thread:c13"] .reply').length === 2);
		expect(field(h, "composer")).toBeNull();
		expect((await calls(key)).at(-1)?.body).toMatchObject({ text: "Thanks.", parent_id: "c13" });
		const [agent, person] = [...tray(h).querySelectorAll('[data-key="thread:c13"] .reply')].map(
			(r) => h.win.getComputedStyle(r).backgroundColor,
		);
		expect(agent).not.toBe(person);
	});

	it("the hint of comment mode says how to point, and the pick of a page with scripts sends a copy of its DOM with the comment", async () => {
		const { key, comments: route } = comments();
		const h = await open({ html: plainPage }, { comments: route });
		const hint = h.doc.getElementById("comment-hint") as HTMLElement;
		expect(hint.hidden).toBe(true);
		await modeOn(h, () => emptyText(h) === "No pending comments");
		expect(hint.hidden).toBe(false);
		expect(hint.textContent).toBe(
			"Click an element · click a picture for a pixel · drag for a region · Esc ends",
		);
		// The page says that it has a script: the host asks it for a copy of its DOM, and waits for
		// the answer. The picker of the page gives it.
		const got = await eventsOf(async () => {
			pageWin(h).postMessage({ cmd: "pick", data: { anchor: picked, live: true } }, "*");
			await until(() => field(h, "composer") !== null);
		});
		expect(got.filter((g) => g.host === "comment.snapshot")).toEqual([
			{ host: "comment.snapshot", data: undefined },
		]);
		type(h, "composer", "Too close to the form.");
		action(h, "save")?.click();
		await until(() => cards(h).length === 1);
		const call = (await calls(key)).at(-1);
		if (!call) throw new Error("the comments route got no POST");
		const snapshot = (
			call.body as { snapshot: { html: string; viewport: { w: number; h: number } } }
		).snapshot;
		expect(snapshot.html.startsWith("<!doctype html>")).toBe(true);
		expect(snapshot.html).toContain("Onboarding flow");
		expect(snapshot.viewport.w).toBeGreaterThan(0);
		expect(snapshot.viewport.h).toBeGreaterThan(0);
		expect(call).toEqual({
			method: "POST",
			route: "",
			body: { version: 3, anchor: picked, text: "Too close to the form.", snapshot },
		});
		await userEvent.keyboard("{Escape}");
		expect(hint.hidden).toBe(true);
	});

	it("the tray with the thumbnail of a pixel, of a region and of a board", async () => {
		const { key, comments: route } = comments();
		await seed(key, [
			comment("c21", {
				anchor: {
					point: {
						path: "img/hero.png",
						natural: { w: 1200, h: 800 },
						x: 412,
						y: 96,
						fx: 0.34,
						fy: 0.12,
					},
				},
				text: "This circle looks like a logo.",
				crop: { state: "ready", w: 256, h: 256 },
			}),
			comment("c22", {
				anchor: { board: "welcome.html", region: { x: 18, y: 332, w: 524, h: 54 } },
				text: "Too much air between the inputs and the buttons.",
				crop: { state: "ready", w: 1144, h: 204 },
			}),
			comment("c23", {
				anchor: { board: "welcome.html" },
				text: "The title is too small.",
				crop: { state: "ready", w: 400, h: 300 },
			}),
		]);
		await page.viewport(1200, 760);
		try {
			const h = await open({ html: plainPage }, { comments: route, title: "Onboarding flow" });
			await modeOn(h, () => tabLabels(h).join() === "Pending 3,Open,Resolved");
			await until(
				() =>
					[...tray(h).querySelectorAll<HTMLImageElement>(".crop img")].every(
						(i) => i.naturalWidth > 0,
					),
				10_000,
			);
			await wait(600);
			await page.screenshot({
				element: h.frame,
				path: `__screenshots__/host-comments-crops-${server.config.browser.name}.png`,
			});
		} finally {
			await page.viewport(414, 896);
		}
	});

	it("the tray with its three tabs, and a page with its pins in comment mode", async () => {
		const { key, comments: route } = comments();
		await seed(key, list);
		await page.viewport(1200, 760);
		try {
			const h = await open({ html: plainPage }, { comments: route, title: "Onboarding flow" });
			await modeOn(h, () => tabLabels(h).join() === "Pending 1,Open 2,Resolved");
			await wait(600);
			await page.screenshot({
				element: h.frame,
				path: `__screenshots__/host-comments-${server.config.browser.name}.png`,
			});
		} finally {
			await page.viewport(414, 896);
		}
	});
});
