import { afterEach, describe, expect, it, vi } from "vitest";
import {
	add,
	addressedText,
	anchored,
	anchorLabel,
	clickTarget,
	deliveryLine,
	edit,
	list,
	originTag,
	pins,
	remove,
	resolve,
	statusText,
	submit,
	tabCounts,
	threads,
} from "../../src/host/comments";
import type {
	Anchor,
	AnchorMatch,
	AnchorReport,
	Batch,
	CommentRecord,
	CommentState,
} from "../../src/runtime/protocol";

// The threads of the review and the calls of the comments route. The tray itself is in the
// browser tests, because it needs a DOM.

const at = "2026-12-21T10:00:00Z";
const cfg = { url: "/artifacts/tok/comments", version: 3 };

const comment = (id: string, extra: Partial<CommentRecord> = {}): CommentRecord => ({
	id,
	artifact_id: "art_1",
	version: 3,
	anchor: { element: { oid: "cta-start", tag: "button", text: "Get started" } },
	text: "This button is too close to the form.",
	author_kind: "user",
	author: "you",
	state: "pending",
	revision: 1,
	created_at: at,
	updated_at: at,
	...extra,
});

/** A batch of the list of a test, with its delivery when it has one. */
const batch = (id: string, version: number, delivery?: Batch["delivery"]): Batch => ({
	id,
	artifact_id: "art_1",
	version,
	note: "",
	comments: ["c1"],
	author: "you",
	created_at: at,
	delivery,
});

/** The state of a comment of the review, with a name for the test. */
const STATES: [string, CommentState][] = [
	["pending", "pending"],
	["open", "open"],
	["sent", "sent"],
	["addressed", "addressed"],
	["resolved", "resolved"],
];

describe("threads of the review", () => {
	it("groups the replies under their root, newest first, and leaves out a reply whose root is not in the list", () => {
		const t = threads(
			[
				comment("c12"),
				comment("c13", { state: "addressed", addressed: 4 }),
				comment("c14", { parent_id: "c13", author_kind: "agent", state: "open" }),
				comment("c99", { parent_id: "c98" }),
			],
			3,
		);
		expect(t.map((x) => [x.root.id, x.replies.map((r) => r.id)])).toEqual([
			["c12", []],
			["c13", ["c14"]],
		]);
	});

	it("counts a pending thread as Pending, a resolved one as Resolved, and each other one as Open", () => {
		const t = threads(
			STATES.map(([name], i) => comment(`c${i + 1}`, { state: name as CommentState })),
			3,
		);
		expect(t.map((x) => x.tab)).toEqual(["pending", "open", "open", "open", "resolved"]);
		expect(tabCounts(t)).toEqual({ pending: 1, open: 3, resolved: 1 });
		expect(tabCounts([])).toEqual({ pending: 0, open: 0, resolved: 0 });
	});

	it("names each kind of place, with the kind first", () => {
		const cases: [Anchor, string][] = [
			[
				{ element: { oid: "cta-start", tag: "button", text: "Get started" } },
				"Element · button “Get started”",
			],
			[{ element: { tag: "img" } }, "Element · img"],
			[{ quote: "Welcome to Acme" }, "Text · “Welcome to Acme”"],
			[{ quote: "grows 12%", element: { tag: "p" } }, "Text · “grows 12%”"],
			[
				{
					point: {
						path: "img/hero.png",
						natural: { w: 1200, h: 800 },
						x: 412,
						y: 96,
						fx: 0.34,
						fy: 0.12,
					},
					element: { path: "body/main/img", tag: "img" },
				},
				"Image · hero.png · 412, 96 px",
			],
			[
				{
					point: {
						src: "https://example.com/a/hero.avif?x=1",
						natural: { w: 1, h: 1 },
						x: 0,
						y: 0,
						fx: 0,
						fy: 0,
					},
				},
				"Image · hero.avif?x=1 · 0, 0 px",
			],
			[{ region: { x: 18, y: 332, w: 524.4, h: 54 } }, "Region · 524 × 54"],
			[{ canvas: { x: 1840, y: 220 }, near: "welcome.html" }, "Canvas · near welcome.html"],
			[{ canvas: { x: 1840, y: 220 } }, "Canvas · near no board"],
			[{ board: "welcome.html" }, "Board · welcome.html"],
			// A block of a board is a block, and a quote with a board is text.
			[{ board: "welcome.html", block: "revenue" }, "Block · revenue"],
			[{ board: "welcome.html", quote: "grows 12%" }, "Text · “grows 12%”"],
			[{ block: "revenue" }, "Block · revenue"],
			[{}, "Comment"],
		];
		for (const [anchor, label] of cases) expect(anchorLabel(anchor)).toBe(label);
	});

	it("makes one pin for each thread, with the version, its number and the state of its root. A missing thread, and a thread of a later version, has no pin", () => {
		const t = threads(
			[
				comment("c1", { anchor: { block: "a" } }),
				comment("c2", { version: 4, state: "addressed", anchor: { block: "b" } }),
				comment("c3", { parent_id: "c2", anchor: { block: "b" } }),
				comment("c4", {
					state: "resolved",
					match: { version: 5, status: "missing", check: "source" },
				}),
				comment("c5", { version: 6, match: { version: 5, status: "same", check: "source" } }),
			],
			5,
		);
		expect(pins(t)).toEqual([
			{
				id: "c1",
				n: 3,
				num: 1,
				state: "pending",
				anchor: { block: "a" },
			},
			{ id: "c2", n: 4, num: 2, state: "addressed", anchor: { block: "b" } },
		]);
		// A state in progress has no later version.
		expect(pins(threads([comment("c5", { version: 6 })], 0)).map((p) => p.id)).toEqual(["c5"]);
	});

	it("orders the threads of all versions newest first, and gives each one its tag, its version, its anchor and its click for the page of a version", () => {
		const t = threads(
			[
				comment("c1", { created_at: "2026-12-21T10:00:00Z" }),
				comment("c2", { version: 2, created_at: "2026-12-21T12:00:00Z" }),
				comment("c3", {
					version: 6,
					state: "addressed",
					addressed: 7,
					created_at: "2026-12-21T11:00:00Z",
				}),
				comment("c4", { state: "addressed", addressed: 5, created_at: "2026-12-20T10:00:00Z" }),
			],
			5,
		);
		expect(t.map((x) => [x.root.id, x.tag, x.from, x.status, x.target])).toEqual([
			["c2", "pending", "from v2", { mark: "none", text: "" }, { scroll: "c2" }],
			[
				"c3",
				"Addressed in v7 · Go to v7",
				"from v6",
				{ mark: "later", text: "From v6" },
				{ open: 6, comment: "c3" },
			],
			["c1", "pending", "from v3", { mark: "none", text: "" }, { scroll: "c1" }],
			["c4", "Addressed in v5", "from v3", { mark: "none", text: "" }, { scroll: "c4" }],
		]);
	});

	it("gives a mark and words to each status of an anchor, the tag of the origin, the words of an addressed thread, and the click of each thread", () => {
		const row = (status: AnchorMatch["status"], changes?: string[]): AnchorMatch => ({
			version: 5,
			status,
			check: "source",
			...(changes ? { changes } : {}),
		});
		const t = threads(
			[
				comment("same", { match: row("same") }),
				comment("changed", { match: row("changed", ["text"]) }),
				comment("missing", { match: row("missing") }),
				comment("pending", { match: row("pending") }),
				comment("later", { version: 6 }),
				comment("old", { version: 2, state: "addressed", addressed: 5 }),
			],
			5,
		);
		const by = (id: string) => t.find((x) => x.root.id === id) as (typeof t)[number];
		expect(t.map((x) => statusText(x, 5))).toEqual([
			{ mark: "none", text: "" },
			{ mark: "changed", text: "Changed since v3" },
			{ mark: "missing", text: "Not in v5" },
			{ mark: "checking", text: "Checking" },
			{ mark: "later", text: "From v6" },
			{ mark: "none", text: "" },
		]);
		expect(originTag(by("old"))).toBe("from v2");
		// The view is older than the version that addressed the thread: the tag says where to go.
		expect(addressedText(by("old"), 3)).toBe("Addressed in v5 · Go to v5");
		expect(addressedText(by("old"), 5)).toBe("Addressed in v5");
		expect(addressedText(by("same"), 5)).toBe("pending");
		expect(t.map((x) => clickTarget(x, 5))).toEqual([
			{ scroll: "same" },
			{ scroll: "changed" },
			{ open: 3, comment: "missing" },
			{ scroll: "pending" },
			{ open: 6, comment: "later" },
			{ scroll: "old" },
		]);
	});

	it("gives a clock, an arrow and a check with the label of the delivery, and null with no delivery", () => {
		const cases: [Batch["delivery"], string][] = [
			[{ state: "queued", label: "Waiting: no linked session" }, "◷"],
			[{ state: "sending", label: "Sending to the waiting session" }, "→"],
			[{ state: "delivered", label: "Sent to the session", at }, "✓"],
		];
		for (const [delivery, symbol] of cases)
			expect(deliveryLine(batch("b7", 3, delivery))).toEqual({ symbol, text: delivery?.label });
		expect(deliveryLine(batch("b7", 3))).toBeNull();
	});
});

describe("the calls of the comments route", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** Stubs fetch and location. Each call records its URL and its init, and answers the body. */
	function stub(body: unknown = {}, status = 200): { url: string; init?: RequestInit }[] {
		const calls: { url: string; init?: RequestInit }[] = [];
		vi.stubGlobal("location", { href: "http://127.0.0.1:7690/h/cap/" });
		vi.stubGlobal("fetch", async (url: URL, init?: RequestInit) => {
			calls.push({ url: String(url), init });
			return new Response(JSON.stringify(body), {
				status,
				headers: { "Content-Type": "application/json" },
			});
		});
		return calls;
	}

	it("each call goes to its route of the config with its body", async () => {
		const root = "http://127.0.0.1:7690/artifacts/tok/comments";
		const anchor: Anchor = { block: "revenue" };
		const calls = stub({ id: "c1" });
		const go = [
			() => list(cfg),
			() => add(cfg, { anchor, text: "Which quarter?", parent_id: "c9" }),
			() => edit(cfg, "c 1", "Changed"),
			() => remove(cfg, "c1"),
			() => resolve(cfg, "c1"),
			() => submit(cfg, "A note"),
		];
		for (const call of go) await call();
		expect(calls.map((c) => [c.url.slice(root.length), c.init?.method, c.init?.body])).toEqual([
			["?all_versions=1&in=3", undefined, undefined],
			["", "POST", JSON.stringify({ version: 3, anchor, text: "Which quarter?", parent_id: "c9" })],
			["/c%201/edit", "POST", JSON.stringify({ text: "Changed" })],
			["/c1/delete", "POST", undefined],
			["/c1/resolve", "POST", undefined],
			["/submit", "POST", JSON.stringify({ version: 3, note: "A note" })],
		]);
		// The calls with no body have no headers either.
		expect(calls.slice(3, 5).map((c) => c.init)).toEqual([{ method: "POST" }, { method: "POST" }]);
	});

	it("asks the route for the threads of all versions, with the version of the page, and gives the answer as it is", async () => {
		const all = {
			comments: [comment("c1"), comment("c2", { version: 2 }), comment("c3", { version: 4 })],
			batches: [batch("b7", 3), batch("b8", 2)],
		};
		const ids = (page: { id: string }[]) => page.map((x) => x.id);
		const calls = stub(all);
		const page = await list(cfg);
		expect(calls.map((c) => c.url)).toEqual([
			"http://127.0.0.1:7690/artifacts/tok/comments?all_versions=1&in=3",
		]);
		expect(ids(page.comments)).toEqual(["c1", "c2", "c3"]);
		expect(ids(page.batches)).toEqual(["b7", "b8"]);
		// A state in progress sends no version.
		await list({ ...cfg, version: 0 });
		expect(calls[1]?.url).toBe("http://127.0.0.1:7690/artifacts/tok/comments?all_versions=1");
		stub({ comments: "none" });
		expect(await list(cfg)).toEqual({ comments: [], batches: [] });
	});

	it("posts the reports of the anchors to the anchored route with the version of the page", async () => {
		const calls = stub({ changed: 1 });
		const reports: AnchorReport[] = [{ comment_id: "c1", status: "changed", changes: ["box"] }];
		expect(await anchored(cfg, { version: 3, reports })).toEqual({ changed: 1 });
		expect(calls[0]).toEqual({
			url: "http://127.0.0.1:7690/artifacts/tok/comments/anchored",
			init: {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ version: 3, reports }),
			},
		});
	});

	it("gives the message of an error envelope, else a line with the status", async () => {
		const calls = {
			list: () => list(cfg),
			add: () => add(cfg, { anchor: {}, text: "x" }),
			submit: () => submit(cfg, ""),
		};
		for (const [name, call] of Object.entries(calls)) {
			stub({ error: { code: "conflict", message: "The comment is not pending." } }, 409);
			await expect(call(), name).rejects.toThrow("The comment is not pending.");
			stub({}, 500);
			await expect(call(), name).rejects.toThrow("the comments route answered 500");
		}
	});
});
