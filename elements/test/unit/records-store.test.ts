import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type RecordChange, RecordsHub, RecordsStore, rowOf } from "../../src/data/records";
import { Bridge, type BridgeWindow } from "../../src/runtime/bridge";
import { type LiveOptions, recordsClient, recordTypes } from "../../src/runtime/records";
import { TrebiRuntime } from "../../src/runtime/trebi";

const fixture = (name: string) =>
	JSON.parse(
		readFileSync(new URL(`../../../contract/records/${name}.json`, import.meta.url), "utf8"),
	);

const BASE = "/apps/garage/";

/** A hub over a stubbed fetch and a live handle that the test drives. */
function setup(answer: (url: URL, init?: RequestInit) => [number, unknown]) {
	const urls: URL[] = [];
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		const u = new URL(url, "http://app");
		const [status, body] = u.pathname.endsWith("/records")
			? [200, fixture("types")]
			: answer(u, init);
		if (!u.pathname.endsWith("/records")) urls.push(u);
		return new Response(JSON.stringify(body), { status });
	});
	const lives: LiveOptions[] = [];
	const runtime = {
		records: (type: string) => recordsClient(BASE, type),
		recordTypes: () => recordTypes(BASE),
		live: (opts: LiveOptions) => {
			lives.push(opts);
			return { close() {} };
		},
	};
	const doc = { hidden: false, addEventListener() {} } as unknown as Document;
	return { hub: new RecordsHub(doc, runtime), urls, lives };
}

afterEach(() => vi.unstubAllGlobals());

describe("records store", () => {
	it("a RowsQuery with where, orderBy, search, and limit gives the B2 list query string", async () => {
		const { hub, urls } = setup(() => [200, fixture("page")]);
		const store = new RecordsStore(hub, "service", { car: "rec_1" });
		await store.query({
			where: { kind: ["Oil", "Tires"], done_on: { gte: "2026-01-01", lt: "2027-01-01" } },
			orderBy: ["-done_on", "kind", "cost", "note"],
			search: "pads",
			limit: 1,
		});
		const p = urls[0]?.searchParams as URLSearchParams;
		expect(p.getAll("where")).toEqual([
			"car:eq:rec_1",
			"kind:in:Oil|Tires",
			"done_on:gte:2026-01-01",
			"done_on:lt:2027-01-01",
		]);
		expect([p.get("sort"), p.get("q"), p.get("limit"), p.get("count")]).toEqual([
			"-done_on,kind,cost",
			"pads",
			"1",
			"1",
		]);
	});

	it("a second page with offset equal to the rows read uses next_cursor", async () => {
		const { hub, urls } = setup(() => [200, fixture("page")]);
		const store = new RecordsStore(hub, "service");
		const first = await store.query({ limit: 1 });
		const second = await store.query({ limit: 1, offset: 1 });
		expect([first.total, second.total]).toEqual([12, 12]);
		expect(urls[1]?.searchParams.get("cursor")).toBe(fixture("page").next_cursor);
		expect(urls).toHaveLength(2);
	});

	it("groupBy and aggregates go to the aggregate route and keep the alias", async () => {
		const { hub, urls } = setup(() => [200, fixture("aggregate")]);
		const rs = await new RecordsStore(hub, "service").query({
			groupBy: ["done_on"],
			aggregates: [{ fn: "sum", column: "cost", as: "spent" }, { fn: "count" }],
		});
		expect(urls[0]?.pathname).toBe("/apps/garage/_trebi/records/service/aggregate");
		expect(urls[0]?.searchParams.getAll("measure")).toEqual(["sum(cost)", "count"]);
		expect(rs.rows).toEqual([{ done_on: "2026-11", spent: 640, count: 2 }]);
	});

	it("rowOf flattens fields and keeps id, revision, and title", () => {
		const item = fixture("item");
		expect(rowOf(item)).toMatchObject({
			id: item.id,
			revision: 2,
			title: "Oil",
			cost: 320,
			created_at: item.created_at,
		});
	});

	it("a 422 invalid gives the fields without the fields. prefix; the message is the daemon text", async () => {
		const { hub } = setup(() => [
			422,
			{
				error: {
					code: "invalid",
					message: "the record is not valid",
					details: { fields: [{ field: "fields.cost", message: "must be a number" }] },
				},
			},
		]);
		await expect(hub.client("service").add({ cost: "x" })).rejects.toMatchObject({
			code: "invalid",
			message: "the record is not valid",
			details: { fields: [{ field: "cost", message: "must be a number" }] },
		});
	});

	it("one live handle per document; a change frame of another type sends no change on the store; resync sends reload", () => {
		const { hub, lives } = setup(() => [200, {}]);
		const seen: RecordChange[] = [];
		let changes = 0;
		hub.addEventListener("change", (e) => seen.push((e as CustomEvent<RecordChange>).detail));
		new RecordsStore(hub, "service").addEventListener("change", () => changes++);
		new RecordsStore(hub, "car");
		expect(lives).toHaveLength(1);
		lives[0]?.onChange({ ...fixture("live.change"), record: "car" });
		expect(changes).toBe(0);
		lives[0]?.onChange(fixture("live.change"));
		expect(changes).toBe(1);
		lives[0]?.onResync?.(200);
		expect([changes, seen.at(-1)?.action]).toEqual([2, "reload"]);
	});

	it("the hub outside /apps/<name>/ throws", () => {
		vi.stubGlobal("location", { pathname: "/a/cap/index.html" });
		const win = { parent: {}, addEventListener() {}, removeEventListener() {} };
		const trebi = new TrebiRuntime(new Bridge(win as unknown as BridgeWindow));
		const hub = new RecordsHub({} as Document, trebi);
		expect(() => hub.client("car")).toThrow("Records need an app page");
	});
});
