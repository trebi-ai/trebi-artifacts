import { afterEach, describe, expect, it, vi } from "vitest";
import { Bridge, BridgeError, type BridgeWindow } from "../../src/runtime/bridge";
import { recordsClient } from "../../src/runtime/records";
import { TrebiRuntime } from "../../src/runtime/trebi";

/** A fetch that records each URL and answers with one reply. */
function stubFetch(status: number, body: unknown) {
	const urls: string[] = [];
	vi.stubGlobal("fetch", async (url: string) => {
		urls.push(url);
		return new Response(JSON.stringify(body), { status });
	});
	return urls;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("records", () => {
	it("builds the list query and escapes the values", async () => {
		const urls = stubFetch(200, { items: [] });
		await recordsClient("/apps/garage/", "service").list({
			where: [
				{ field: "note", op: "contains", value: "why? a:b&c" },
				{ field: "kind", op: "in", value: ["Oil", "Tires"] },
			],
			sort: ["-done_on", "kind"],
			cursor: "abc=",
			count: true,
		});
		const url = urls[0] ?? "";
		expect(url).toBe(
			"/apps/garage/_trebi/records/service?where=note%3Acontains%3Awhy%3F+a%3Ab%26c&where=kind%3Ain%3AOil%7CTires&sort=-done_on%2Ckind&cursor=abc%3D&count=1",
		);
	});

	it("turns an error envelope into a BridgeError", async () => {
		stubFetch(409, { error: { code: "in_use", message: "in use", details: { count: 3 } } });
		const err = await recordsClient("/apps/garage/", "car")
			.remove("rec_1")
			.catch((e: unknown) => e);
		expect(err).toBeInstanceOf(BridgeError);
		expect(err).toMatchObject({ code: "in_use", message: "in use", details: { count: 3 } });
	});

	it("is null outside an app page", () => {
		vi.stubGlobal("location", { pathname: "/a/cap/index.html" });
		const win = { parent: {}, addEventListener() {}, removeEventListener() {} };
		const trebi = new TrebiRuntime(new Bridge(win as unknown as BridgeWindow));
		expect(trebi.records("car")).toBeNull();
		expect(trebi.live({ onChange() {} })).toBeNull();
	});
});
