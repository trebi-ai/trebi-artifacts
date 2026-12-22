import { afterEach, describe, expect, inject, it } from "vitest";
import type { Anchor, AnchorMatch, AnchorStatus, Box } from "../../src/runtime/protocol";
import { host, sent } from "../helpers/frame";
import { wait } from "../helpers/page";

// The match of an anchor of an older version on the page: relocate and measure, the twins of
// the Go Relocator. Each case of contract/anchor shows its page of v2 in a frame, and the page
// reports the status of its pending row.

const origin = inject("packServer");
const frames: HTMLIFrameElement[] = [];

afterEach(() => {
	for (const f of frames.splice(0)) f.remove();
});

/** For each case of contract/anchor: the file of its v2 that a page shows, and the status that the page reports for a pending row. Null: the page has nothing to report. An empty file: no page decides (the canvas viewer or the doc viewer does). */
const CASES: Record<string, { file: string; status: AnchorStatus | null }> = {
	// The button moved to another parent: its box in the fixture is the box of v1.
	"oid-moved": { file: "index.html", status: "changed" },
	"id-kept": { file: "index.html", status: "same" },
	"path-text-changed": { file: "index.html", status: "changed" },
	"text-only": { file: "index.html", status: "same" },
	"element-removed": { file: "index.html", status: "missing" },
	"image-same": { file: "index.html", status: "same" },
	// A page cannot compare the bytes of a picture: the source did, and the page has no box to add.
	"image-changed": { file: "index.html", status: null },
	"image-resized": { file: "index.html", status: "missing" },
	"image-outside": { file: "index.html", status: "same" },
	"region-elements": { file: "index.html", status: "changed" },
	"board-removed": { file: "", status: null },
	// The script of the board changes the text of its button.
	"script-board-pending": { file: "a.html", status: "changed" },
	"doc-quote-moved": { file: "", status: null },
};

/** Opens a file of a case in a frame, in comment mode. */
async function open(caseName: string, file: string): Promise<Window> {
	const frame = document.createElement("iframe");
	frame.style.cssText = "width: 600px; height: 700px; border: 0";
	const loaded = new Promise<void>((r) =>
		frame.addEventListener("load", () => r(), { once: true }),
	);
	frame.src = `${origin}/a/anchor.${caseName}.v2/${file}`;
	document.body.append(frame);
	frames.push(frame);
	await loaded;
	const win = frame.contentWindow as Window;
	host(win, "comment.mode", { on: true });
	await wait(300);
	return win;
}

interface Report {
	comment_id: string;
	status: AnchorStatus;
	anchor?: Anchor;
	changes?: string[];
}

/** Sends one thread to the page and gives the reports of its anchors that the page posts. The page posts its boxes first. */
async function reports(win: Window, anchor: Anchor, match: AnchorMatch): Promise<Report[]> {
	const got = await sent(
		win,
		2,
		() =>
			host(win, "comment.pins", {
				pins: [{ id: "c1", n: 1, num: 1, state: "open", anchor, match }],
			}),
		1500,
	);
	const sent_ = got.find((g) => g.got === "comment.anchored");
	return sent_ ? (sent_.data as { reports: Report[] }).reports : [];
}

describe("the match of an anchor on the page", () => {
	it("each case of contract/anchor gives its status, and a case that no page decides has its row here", async () => {
		const cases = (await (await fetch(`${origin}/anchor/cases.json`)).json()) as string[];
		expect(cases.filter((c) => !(c in CASES))).toEqual([]);
		for (const [name, c] of Object.entries(CASES)) {
			if (!c.file) continue;
			const read = async (file: string) =>
				(await (await fetch(`${origin}/a/anchor.${name}/${file}`)).json()) as Anchor;
			const anchor = await read("anchor.json");
			// A row that the source decided keeps its status: a pending one needs the page.
			const match: AnchorMatch =
				c.status === null
					? { ...((await read("want.json")) as AnchorMatch) }
					: { version: 2, status: "pending", check: "source" };
			const got = await reports(await open(name, c.file), anchor, match);
			if (c.status === null) expect(got, name).toEqual([]);
			else
				expect(
					got.map((r) => r.status),
					name,
				).toEqual([c.status]);
		}
	});

	it("a row from the source reports a box that moved, with its change; a page at another width reports no box; a box that stayed makes the row a layout", async () => {
		const anchor: Anchor = {
			element: {
				oid: "cta-start",
				tag: "button",
				text: "Get started",
				box: { x: 0, y: 0, w: 1, h: 1 },
			},
			viewport: { w: 600, h: 700 },
		};
		const same: AnchorMatch = { version: 2, status: "same", check: "source" };
		const moved = await reports(await open("oid-moved", "index.html"), anchor, same);
		expect(moved).toEqual([
			{
				comment_id: "c1",
				status: "changed",
				changes: ["box"],
				anchor: expect.objectContaining({ element: expect.objectContaining({ tag: "button" }) }),
			},
		]);
		// The width of the frame at the comment is not the width of this page: the box does not count.
		const narrow = { ...anchor, viewport: { w: 500, h: 700 } };
		expect(await reports(await open("oid-moved", "index.html"), narrow, same)).toEqual([]);
		// The box of the button on the page, from the boxes that the page posts.
		const win = await open("oid-moved", "index.html");
		const got = await sent(win, 1, () =>
			host(win, "comment.pins", { pins: [{ id: "c1", n: 1, num: 1, state: "open", anchor }] }),
		);
		const box = (got[0]?.data as { boxes: Record<string, Box> } | undefined)?.boxes.c1;
		if (!box) throw new Error("the page sent no box for the pin");
		const placed: Anchor = {
			...anchor,
			element: { oid: "cta-start", tag: "button", text: "Get started", box },
		};
		// A box that stayed makes the row a layout. A row from the layout has nothing to report.
		const kept = await reports(await open("oid-moved", "index.html"), placed, same);
		expect(kept.map((r) => [r.status, r.changes])).toEqual([["same", undefined]]);
		expect(
			await reports(await open("oid-moved", "index.html"), placed, { ...same, check: "layout" }),
		).toEqual([]);
	});

	it("a hint finds the element when the anchor of the origin is gone, and a quote is found across the nodes of its text", async () => {
		const pageId = `rl${Math.random().toString(36).slice(2, 8)}`;
		const res = await fetch(`${origin}/__pages/${pageId}`, {
			method: "POST",
			body: JSON.stringify({
				html: '<!doctype html><html><head><script type="module" src="/_t/elements@1/live.js"></script></head><body><p id="text">Revenue <b>grows 12%</b> in Q4.</p><footer><button>Get started</button></footer></body></html>',
			}),
		});
		expect(res.status).toBe(200);
		const frame = document.createElement("iframe");
		frame.style.cssText = "width: 600px; height: 700px; border: 0";
		const loaded = new Promise<void>((r) =>
			frame.addEventListener("load", () => r(), { once: true }),
		);
		frame.src = `${origin}/a/${pageId}/`;
		document.body.append(frame);
		frames.push(frame);
		await loaded;
		const win = frame.contentWindow as Window;
		host(win, "comment.mode", { on: true });
		await wait(300);
		// The path and the text of the origin are gone: the locator of the row finds the button.
		const origin_ = { element: { path: "main > button", tag: "button", text: "Begin" } };
		const hint = { element: { path: "footer > button", tag: "button", text: "Get started" } };
		const got = await reports(win, origin_, {
			version: 2,
			status: "pending",
			anchor: hint,
			check: "source",
		});
		expect(got.map((r) => [r.status, r.anchor?.element?.path])).toEqual([
			["changed", "footer > button"],
		]);
		// A quote that spans two text nodes is a range.
		const quote = { quote: "grows 12%" };
		const boxes = await sent(win, 1, () =>
			host(win, "comment.pins", {
				pins: [{ id: "c9", n: 1, num: 1, state: "open", anchor: quote }],
			}),
		);
		expect(Object.keys((boxes[0] as unknown as { data: { boxes: object } }).data.boxes)).toEqual([
			"c9",
		]);
	});
});
