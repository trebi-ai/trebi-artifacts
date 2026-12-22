import { afterEach, describe, expect, it, vi } from "vitest";
import {
	add,
	anchorLabel,
	deliveryLine,
	edit,
	list,
	pins,
	remove,
	resolve,
	submit,
	tabCounts,
	threads,
} from "../../src/host/comments";
import type { Anchor, Batch, CommentRecord, CommentState, Pin } from "../../src/runtime/protocol";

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
	it("groups the replies under their root, in the order of the list, and leaves out a reply whose root is not in the list", () => {
		const t = threads([
			comment("c12"),
			comment("c13", { state: "addressed", addressed: 4 }),
			comment("c14", { parent_id: "c13", author_kind: "agent", state: "open" }),
			comment("c99", { parent_id: "c98" }),
		]);
		expect(t.map((x) => [x.root.id, x.replies.map((r) => r.id)])).toEqual([
			["c12", []],
			["c13", ["c14"]],
		]);
	});

	it("counts a pending thread as Pending, a resolved one as Resolved, and each other one as Open", () => {
		const t = threads(
			STATES.map(([name], i) => comment(`c${i + 1}`, { state: name as CommentState })),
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

	it("makes one pin for each thread, with the version and the state of its root", () => {
		const want: Pin[] = [
			{ id: "c1", n: 3, num: 1, state: "pending", anchor: { block: "a" } },
			{ id: "c2", n: 4, num: 2, state: "addressed", anchor: { block: "b" } },
		];
		const t = threads([
			comment("c1", { anchor: { block: "a" } }),
			comment("c2", { version: 4, state: "addressed", anchor: { block: "b" } }),
			comment("c3", { parent_id: "c2", anchor: { block: "b" } }),
		]);
		expect(pins(t)).toEqual(want);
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
			["", undefined, undefined],
			["", "POST", JSON.stringify({ version: 3, anchor, text: "Which quarter?", parent_id: "c9" })],
			["/c%201/edit", "POST", JSON.stringify({ text: "Changed" })],
			["/c1/delete", "POST", undefined],
			["/c1/resolve", "POST", undefined],
			["/submit", "POST", JSON.stringify({ version: 3, note: "A note" })],
		]);
		// The calls with no body have no headers either.
		expect(calls.slice(3, 5).map((c) => c.init)).toEqual([{ method: "POST" }, { method: "POST" }]);
	});

	it("lists only the comments and the batches of the open version, and all of them when the version is 0", async () => {
		const all = {
			comments: [comment("c1"), comment("c2", { version: 2 }), comment("c3", { version: 4 })],
			batches: [
				batch("b7", 3, { state: "queued", label: "Waiting: no linked session" }),
				batch("b8", 2),
			],
		};
		const ids = (page: { id: string }[]) => page.map((x) => x.id);
		stub(all);
		const open = await list(cfg);
		expect(ids(open.comments)).toEqual(["c1"]);
		expect(ids(open.batches)).toEqual(["b7"]);
		const every = await list({ ...cfg, version: 0 });
		expect(ids(every.comments)).toEqual(["c1", "c2", "c3"]);
		expect(ids(every.batches)).toEqual(["b7", "b8"]);
		stub({ comments: "none" });
		expect(await list(cfg)).toEqual({ comments: [], batches: [] });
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
