import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	type CallRequest,
	decode,
	ERROR_CODES,
	encode,
	encodeCancel,
	encodeEvent,
	encodeHello,
	PROTOCOL,
	type RecordPage,
} from "../../src/runtime/protocol";

const dir = path.resolve(import.meta.dirname, "../../../contract");

function fixture(name: string): Record<string, unknown> {
	return JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8"));
}

function names(prefix: string): string[] {
	return readdirSync(dir)
		.filter((f) => f.startsWith(prefix) && f.endsWith(".json"))
		.map((f) => f.slice(0, -".json".length))
		.sort();
}

describe("trebi-artifact/1 fixtures", () => {
	it("encodes each request fixture to the same JSON", () => {
		const requests = names("request.");
		expect(requests.length).toBeGreaterThan(0);
		for (const name of requests) {
			const f = fixture(name) as { id: string; capability: string; method: string; args?: unknown };
			const req = { capability: f.capability, method: f.method, args: f.args } as CallRequest;
			if (f.args === undefined) delete (req as { args?: unknown }).args;
			expect(JSON.parse(JSON.stringify(encode(req, f.id))), name).toEqual(f);
		}
	});

	it("encodes hello, cancel and the page events to the same JSON", () => {
		expect(encodeHello("trebi.js/1")).toEqual(fixture("hello"));
		expect(encodeCancel("c7")).toEqual(fixture("cancel"));
		for (const name of [
			"page.error",
			"page.ready",
			"canvas.open",
			"canvas.close",
			"canvas.link",
			"canvas.step",
			"page.scroll",
			"page.live",
			"page.patched",
			"page.remount",
			"comment.pick",
			"comment.under",
			"comment.snapshotted",
			"comment.key",
			"comment.anchored",
		] as const) {
			const f = fixture(`event.${name}`) as { data: never };
			expect(encodeEvent(name, f.data), name).toEqual(fixture(`event.${name}`));
		}
		for (const name of [
			"files.changed",
			"scroll.restore",
			"live.jump",
			"comment.mode",
			"comment.pins",
			"comment.region",
			"comment.snapshot",
		] as const) {
			const f = fixture(`event.${name}`) as { data: never };
			expect(encodeEvent(name, f.data), name).toEqual(fixture(`event.${name}`));
		}
		// The same event with a text anchor: the quote, the text around it, and the element of its block.
		const pickText = fixture("event.comment.pick.text") as { data: never };
		expect(encodeEvent("comment.pick", pickText.data)).toEqual(fixture("event.comment.pick.text"));
		// The same event with a pixel, a region, a canvas position or a board.
		for (const kind of ["point", "region", "canvas", "board"]) {
			const f = fixture(`event.comment.pick.${kind}`) as { data: never };
			expect(encodeEvent("comment.pick", f.data), kind).toEqual(
				fixture(`event.comment.pick.${kind}`),
			);
		}
		// The same events for a board of a canvas: the viewer names the board, and Show goes to it.
		const patchedBoard = fixture("event.page.patched.board") as { data: never };
		expect(encodeEvent("page.patched", patchedBoard.data)).toEqual(
			fixture("event.page.patched.board"),
		);
		const jumpBoard = fixture("event.live.jump.board") as { data: never };
		expect(encodeEvent("live.jump", jumpBoard.data)).toEqual(fixture("event.live.jump.board"));
		// The same events with the anchor of a remount.
		const scrollAnchor = fixture("event.page.scroll.anchor") as { data: never };
		expect(encodeEvent("page.scroll", scrollAnchor.data)).toEqual(
			fixture("event.page.scroll.anchor"),
		);
		const restoreAnchor = fixture("event.scroll.restore.anchor") as { data: never };
		expect(encodeEvent("scroll.restore", restoreAnchor.data)).toEqual(
			fixture("event.scroll.restore.anchor"),
		);
	});

	it("encodes the body of a call from an app page with no cap", () => {
		const hello = fixture("app-bridge-call.hello") as { hello: unknown };
		expect({ hello: encodeHello("trebi.js/1") }).toEqual(hello);
		const call = fixture("app-bridge-call.request") as {
			request: { id: string; capability: string; method: string };
		};
		expect({
			request: encode(
				{ capability: call.request.capability, method: call.request.method } as CallRequest,
				call.request.id,
			),
		}).toEqual(call);
	});

	it("decodes each response fixture", () => {
		const frames = [
			...names("response."),
			...names("error."),
			...names("event."),
			...names("ready"),
		];
		for (const name of frames) {
			const f = fixture(name) as { type: string };
			const got = decode(f);
			expect(got, name).not.toBeNull();
			expect(got?.type, name).toBe(f.type);
			expect(got, name).toEqual(f);
		}
	});

	it("reads each record fixture", () => {
		const records = readdirSync(path.join(dir, "records")).map((f) => f.slice(0, -".json".length));
		expect(records.length).toBeGreaterThan(0);
		for (const name of records) {
			expect(() => fixture(`records/${name}`), name).not.toThrow();
		}
		for (const name of records.filter((n) => n.startsWith("live."))) {
			expect(fixture(`records/${name}`).v, name).toBe(PROTOCOL);
		}
		const page = fixture("records/page") as unknown as RecordPage;
		expect(page.items[0]).toEqual(fixture("records/item"));
		const db = fixture("response.db.get.records") as { result: { record: { doc: unknown } } };
		expect(db.result.record.doc).toEqual(page.items[0]?.fields);
	});

	it("decodes ready with the declared capabilities", () => {
		const ready = decode(fixture("ready"));
		expect(ready?.type === "ready" && ready.capabilities).toEqual([
			"data",
			"connectors",
			"db",
			"ask",
			"downloads",
		]);
	});

	it("returns null for a foreign protocol, an unknown type and a bad frame", () => {
		expect(decode({ ...fixture("ready"), v: "trebi-artifact/2" })).toBeNull();
		expect(decode({ type: "ready" })).toBeNull();
		expect(decode({ v: PROTOCOL, type: "hello", runtime: "x" })).toBeNull();
		expect(decode({ v: PROTOCOL, type: "response" })).toBeNull();
		expect(decode({ v: PROTOCOL, type: "error", id: "a", error: { code: 1 } })).toBeNull();
		expect(decode("ready")).toBeNull();
		expect(decode(null)).toBeNull();
	});

	it("has one error fixture for each error code", () => {
		const codes = names("error.").map((n) => n.slice("error.".length));
		expect(codes).toEqual([...ERROR_CODES].sort());
		for (const code of codes) {
			expect((fixture(`error.${code}`).error as { code: string }).code).toBe(code);
		}
	});

	it("uses the protocol version of the fixtures", () => {
		for (const name of [...names("request."), ...names("response."), "hello", "ready"]) {
			expect(fixture(name).v, name).toBe(PROTOCOL);
		}
	});
});
