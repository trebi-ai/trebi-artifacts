import { afterEach, describe, expect, it, vi } from "vitest";
import { UrlSource } from "../../src/data/url";

const answer = (status: number, body: unknown) =>
	vi.fn(async (_url: URL) => new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("UrlSource", () => {
	it("builds offset, limit, sort, and q", async () => {
		const fetch = answer(200, { rows: [{ a: 1 }], total: 9 });
		vi.stubGlobal("fetch", fetch);
		const source = new UrlSource(new URL("http://x/apps/garage/rows?car=1"));
		const rs = await source.query({ offset: 100, limit: 50, orderBy: ["-cost"], search: "oil" });
		expect(String(fetch.mock.calls[0]?.[0])).toBe(
			"http://x/apps/garage/rows?car=1&offset=100&limit=50&sort=-cost&q=oil",
		);
		expect(rs).toMatchObject({ rows: [{ a: 1 }], total: 9, columns: [] });
	});

	it("an error envelope gives its message", async () => {
		vi.stubGlobal("fetch", answer(422, { error: { code: "invalid", message: "No such car" } }));
		const source = new UrlSource(new URL("http://x/rows"));
		await expect(source.query()).rejects.toThrow("No such car");
	});
});
